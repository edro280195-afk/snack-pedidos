using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using SnackPedidos.Api.Customers;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Common;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Api.Stores;

/// <summary>
/// Las tiendas que decidieron aparecer, de todos lados. La lista dice cuáles son, dónde quedan y qué venden, para poder
/// buscarlas; lo demás se lee de una por una, con el aislamiento de siempre. Se renueva cada minuto para que mucha gente
/// mirando no canse a la base.
/// </summary>
public sealed class StoreDirectory(
    BusinessDatabase database, IMemoryCache cache, PhotoStorage photos, PlanTerms terms, TimeProvider clock)
{
    public const int PageSize = 20;
    private const int MaxPins = 1000;
    private const int MaxHighlights = 3;
    private const int MaxMatches = 3;
    private const int ReadersAtOnce = 4;
    private static readonly TimeSpan CacheAge = TimeSpan.FromMinutes(1);
    private static readonly object ListKey = new();

    /// <summary>Las que están alrededor de una persona, de la más cercana a la más lejana.</summary>
    /// <param name="text">Tienda o antojo. Vacío para verlas todas.</param>
    /// <param name="craving">Uno de los antojos de <see cref="Cravings"/>, o vacío.</param>
    public async Task<StoreList> FindAsync(StoreZone zone, string? text, string? craving, int skip, CancellationToken cancellationToken)
    {
        var words = SearchText.Words(text ?? string.Empty);
        var inZone = await ListAsync(zone, cancellationToken);
        var ranked = inZone.Where(store => store.Has(words) && store.Sells(craving)).OrderByDescending(store => store.Attending).ToList();
        var page = ranked.Skip(skip).Take(PageSize).ToList();
        var cards = await ReadCardsAsync(page, cancellationToken);
        return new StoreList(
            [.. page.Zip(cards).Where(pair => pair.Second is not null).Select(pair => new FoundStore(pair.Second!, pair.First.Matching(words)))],
            ranked.Count,
            inZone.Count,
            inZone is [var nearest, ..] ? nearest.City : null,
            [.. Cravings.InOrder(inZone.SelectMany(store => store.Cravings))]);
    }

    /// <summary>Las mismas, todas juntas para el mapa.</summary>
    public async Task<IReadOnlyList<StorePin>> FindPinsAsync(
        StoreZone zone, string? text, string? craving, CancellationToken cancellationToken)
    {
        var words = SearchText.Words(text ?? string.Empty);
        return
        [
            .. (await ListAsync(zone, cancellationToken))
                .Where(store => store.Has(words) && store.Sells(craving))
                .OrderByDescending(store => store.Attending)
                .Take(MaxPins)
                .Select(store => new StorePin(store.Slug, store.Name, store.Latitude, store.Longitude, store.Attending)),
        ];
    }

    /// <returns>Nulo si la tienda no aparece: para quien pregunta es lo mismo que si no existiera.</returns>
    public async Task<StorePage?> ReadPageAsync(Guid businessId, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        return await db.InTransactionAsync(
            async token => await ReadCardAsync(db, token) is var (card, front, business, menu)
                ? new StorePage(
                    card,
                    front.Phone,
                    await PickupGate.FindProblemAsync(db, business, front, terms, clock.GetUtcNow(), card.Upcoming, token) is null,
                    menu)
                : null,
            cancellationToken);
    }

    /// <summary>Lo que el dueño acaba de encender, apagar o corregir se ve de inmediato.</summary>
    public void Forget(Guid businessId)
    {
        cache.Remove(ListKey);
        cache.Remove(CardKey(businessId));
    }

    public static StoreVisibility VisibilityOf(Business business, bool listed, DateTimeOffset now, PlanTerms terms) =>
        !listed ? StoreVisibility.Off
        : PlanState.Of(business).StatusAt(now, terms) switch
        {
            PlanStatus.Practice => StoreVisibility.Practice,
            PlanStatus.Suspended => StoreVisibility.Paused,
            _ => StoreVisibility.Visible,
        };

    /// <summary>Las de una zona, de la más cercana a la más lejana.</summary>
    private async Task<IReadOnlyList<ListedStore>> ListAsync(StoreZone zone, CancellationToken cancellationToken) =>
    [
        .. (await ListAsync(cancellationToken))
            .Select(store => (Store: store, Km: zone.DistanceTo(store.Latitude, store.Longitude)))
            .Where(found => found.Km <= StoreZone.RadiusKm)
            .OrderBy(found => found.Km)
            .ThenBy(found => found.Store.Name, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(found => found.Store.BusinessId)
            .Select(found => found.Store),
    ];

    private async Task<IReadOnlyList<ListedStore>> ListAsync(CancellationToken cancellationToken)
    {
        if (cache.TryGetValue(ListKey, out IReadOnlyList<ListedStore>? known))
        {
            return known!;
        }

        await using var db = database.Open(null);
        var rows = await db.InTransactionAsync(
            token => db.Database
                .SqlQuery<ListedRow>(
                    $"SELECT business_id, slug, name, state, city, latitude, longitude, attending, categories, products FROM listed_stores()")
                .ToListAsync(token),
            cancellationToken);
        return cache.Set<IReadOnlyList<ListedStore>>(ListKey, [.. rows.Select(row => new ListedStore(row))], CacheAge);
    }

    private async Task<IReadOnlyList<StoreCard?>> ReadCardsAsync(IReadOnlyList<ListedStore> stores, CancellationToken cancellationToken)
    {
        var cards = new StoreCard?[stores.Count];
        await Parallel.ForAsync(
            0,
            stores.Count,
            new ParallelOptions { MaxDegreeOfParallelism = ReadersAtOnce, CancellationToken = cancellationToken },
            async (index, token) => cards[index] = await FindCardAsync(stores[index].BusinessId, token));
        return cards;
    }

    private async Task<StoreCard?> FindCardAsync(Guid businessId, CancellationToken cancellationToken)
    {
        if (cache.TryGetValue(CardKey(businessId), out StoreCard? known))
        {
            return known;
        }

        await using var db = database.Open(businessId);
        var card = await db.InTransactionAsync(async token => (await ReadCardAsync(db, token))?.Card, cancellationToken);
        return cache.Set(CardKey(businessId), card, CacheAge);
    }

    private async Task<(StoreCard Card, Storefront Front, Business Business, CatalogView Menu)?> ReadCardAsync(
        AppDbContext db, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        var business = await db.Set<Business>().AsNoTracking().SingleAsync(cancellationToken);
        if (await db.Set<Storefront>().AsNoTracking().SingleOrDefaultAsync(cancellationToken) is not { } front
            || VisibilityOf(business, front.Listed, now, terms) != StoreVisibility.Visible)
        {
            return null;
        }

        var menu = CatalogReader.OnlyAvailable(await CatalogReader.ReadAsync(db, cancellationToken));
        var art = menu.Categories.ToDictionary(category => category.Id, category => category.ArtKey);
        var card = new StoreCard(
            business.Slug,
            business.Name,
            business.LogoId,
            photos.PublicFolder(business.Id),
            front.Address,
            front.State,
            front.City,
            front.Latitude,
            front.Longitude,
            business.Timezone,
            await db.Set<SalesDay>().AnyAsync(day => day.ClosedAt == null, cancellationToken),
            await new OpeningHoursService(db, clock).ReadUpcomingAsync(new StoreClock(business.Timezone), cancellationToken),
            [
                .. menu.Products
                    .OrderBy(product => product.PhotoId is null)
                    .Take(MaxHighlights)
                    .Select(product => new StoreHighlight(product.Name, product.PhotoId, product.PhotoColor, art[product.CategoryId])),
            ],
            front.CoverId,
            menu.Products.Min(product => (decimal?)product.BasePrice),
            front.TakesOrders);
        return (card, front, business, menu);
    }

    private static (Type, Guid) CardKey(Guid businessId) => (typeof(StoreDirectory), businessId);

    private sealed record ListedRow(
        Guid BusinessId,
        string Slug,
        string Name,
        string State,
        string City,
        decimal Latitude,
        decimal Longitude,
        bool Attending,
        string[] Categories,
        string[] Products);

    /// <summary>Una tienda con sus palabras ya preparadas para buscarla.</summary>
    private sealed class ListedStore(ListedRow row)
    {
        private readonly string[] _words =
            [.. new[] { row.Name, row.City, row.State }.Concat(row.Categories).Concat(row.Products).SelectMany(SearchText.Words).Distinct()];

        public IReadOnlySet<string> Cravings { get; } = Domain.Common.Cravings.In(row.Categories.Concat(row.Products));
        public Guid BusinessId => row.BusinessId;
        public string Slug => row.Slug;
        public string Name => row.Name;
        public string City => row.City;
        public decimal Latitude => row.Latitude;
        public decimal Longitude => row.Longitude;
        public bool Attending => row.Attending;

        /// <summary>"elotes reynosa" pide las dos cosas.</summary>
        public bool Has(string[] wanted) => wanted.All(word => SearchText.Finds(word, _words));

        public bool Sells(string? craving) => string.IsNullOrEmpty(craving) || Cravings.Contains(craving);

        public IReadOnlyList<string> Matching(string[] wanted) => wanted.Length == 0
            ? []
            : [.. row.Products.Where(product => SearchText.Words(product) is var words && wanted.Any(word => SearchText.Finds(word, words))).Take(MaxMatches)];
    }
}
