using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Rules;

/// <summary>La tienda de rules/shop.json en la base real, con su gente ya adentro del mostrador y de la cocina.</summary>
public sealed partial class ScenarioShop
{
    private const string Date = "2026-12-20T";
    private static readonly DateTimeOffset Opened = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

    private readonly ApiHost _api;
    private readonly Dictionary<string, Guid> _ids = [];
    private readonly Dictionary<DeviceRole, AccessDevice> _devices = [];
    private AccessBusiness _access = null!;

    private ScenarioShop(ApiHost api) => _api = api;

    public Guid BusinessId => _access.Id;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    public static async Task<ScenarioShop> CreateAsync(ApiHost api, JsonObject? settings = null)
    {
        var shop = new ScenarioShop(api);
        await shop.SeedAsync(RuleFiles.Read("shop.json")["state"]!, settings);
        return shop;
    }

    /// <summary>Convierte "@algo" en un identificador real y las horas sueltas en fechas completas.</summary>
    public JsonNode? Translate(JsonNode? node) => node switch
    {
        JsonObject data => new JsonObject(data.Select(entry => KeyValuePair.Create(TranslateKey(entry.Key), Translate(entry.Value)))),
        JsonArray list => new JsonArray([.. list.Select(Translate)]),
        JsonValue value when value.TryGetValue<string>(out var text) => TranslateKey(text),
        _ => node?.DeepClone(),
    };

    /// <summary>Lo contrario: deja el estado del servidor escrito como en los casos.</summary>
    public JsonNode? Restore(JsonNode? node)
    {
        var aliases = _ids.ToDictionary(entry => entry.Value.ToString(), entry => entry.Key);
        return RestoreNode(node);

        JsonNode? RestoreNode(JsonNode? current) => current switch
        {
            JsonObject data => new JsonObject(data.Select(entry => KeyValuePair.Create(entry.Key, RestoreNode(entry.Value)))),
            JsonArray list => new JsonArray([.. list.Select(RestoreNode)]),
            JsonValue value when value.TryGetValue<string>(out var text) => aliases.GetValueOrDefault(text) ?? RestoreTime(text),
            _ => current?.DeepClone(),
        };
    }

    public Guid Id(string alias)
    {
        if (!_ids.TryGetValue(alias, out var id))
        {
            // Crecen en el orden en que aparecen, igual que los que genera la tableta.
            _ids.Add(alias, id = Guid.CreateVersion7(DateTimeOffset.UtcNow.AddMilliseconds(_ids.Count)));
        }

        return id;
    }

    public CommandEnvelope Command(JsonNode step)
    {
        var type = step["type"]!.GetValue<string>();
        var payload = Translate(step["payload"])!.AsObject();
        if (type == "order.create")
        {
            payload["publicToken"] = NewPublicToken();
        }

        return new CommandEnvelope(
            Guid.CreateVersion7(),
            type,
            Id(step["by"]?.GetValue<string>() ?? "@cashier"),
            ReadTime(step["at"]!),
            JsonSerializer.SerializeToElement(payload));
    }

    public static string NewPublicToken() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(16)).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public Task<CommandBatchResult> SendAsync(DeviceRole device, IReadOnlyList<CommandEnvelope> commands) =>
        WithServicesAsync(device, services => services.GetRequiredService<CommandProcessor>().ApplyAsync(commands, Token));

    public async Task<JsonObject> SnapshotAsync(DeviceRole device = DeviceRole.Counter, long? since = null)
    {
        var state = await WithServicesAsync(device, services => services.GetRequiredService<StateReader>().ReadAsync(since, Token));
        return JsonSerializer.SerializeToNode(state, ApiHost.Json)!.AsObject();
    }

    /// <summary>Lo que hará la página del cliente: no es un comando porque no viene de un equipo del negocio.</summary>
    public async Task RequestAsync(JsonNode step)
    {
        var data = Translate(step["payload"])!;
        await WithServicesAsync(DeviceRole.Counter, services => services.GetRequiredService<AppDbContext>() is var db
            ? db.InTransactionAsync(
                async token =>
                {
                    var ticket = await TicketStore.FindAsync(db, data["orderId"].Deserialize<Guid>(), token);
                    var product = await db.FindAsync<Product>([data["productId"].Deserialize<Guid>()], token);
                    var item = new NewItem(
                        data["itemId"].Deserialize<Guid>(), product!.Id, product.CategoryId, product.Name, null, data["unitPrice"]!.GetValue<decimal>(), []);
                    Assert.Null(ticket!.Request(item, requestsAllowed: true, ReadTime(step["at"]!)));
                    TicketStore.Track(db, ticket);
                    await db.SaveChangesAsync(token);
                    return true;
                },
                Token)
            : Task.FromResult(false));
    }

    /// <summary>Lo que manda un cliente desde la app. Tampoco es un comando.</summary>
    public async Task PickupAsync(JsonNode step)
    {
        var data = Translate(step["payload"])!;
        var at = ReadTime(step["at"]!);
        await WithServicesAsync(DeviceRole.Counter, services => services.GetRequiredService<AppDbContext>() is var db
            ? db.InTransactionAsync(
                async token =>
                {
                    var items = new List<NewItem>();
                    foreach (var wanted in data["items"]!.AsArray())
                    {
                        var product = await db.FindAsync<Product>([wanted!["productId"].Deserialize<Guid>()], token);
                        items.Add(new NewItem(
                            wanted["itemId"].Deserialize<Guid>(), product!.Id, product.CategoryId, product.Name, null,
                            wanted["unitPrice"]!.GetValue<decimal>(), []));
                    }

                    db.Add(new PickupRequest
                    {
                        Id = data["orderId"].Deserialize<Guid>(),
                        SalesDayId = await db.Set<SalesDay>().Where(day => day.ClosedAt == null).Select(day => day.Id).SingleAsync(token),
                        PublicToken = NewPublicToken(),
                        CustomerName = Text(data, "customerName"),
                        Phone = "8991234567",
                        PhoneHash = "huella",
                        Items = items,
                        Total = items.Sum(item => item.UnitPrice),
                        CreatedAt = at,
                        ExpiresAt = at + PickupRequest.Patience,
                    });
                    await db.SaveChangesAsync(token);
                    return true;
                },
                Token)
            : Task.FromResult(false));
    }

    public async Task<T> WithServicesAsync<T>(DeviceRole device, Func<IServiceProvider, Task<T>> run)
    {
        await using var scope = _api.Services.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<BusinessContext>().Use(BusinessId);
        scope.ServiceProvider.GetRequiredService<CurrentAccess>().Set(
            _access,
            _devices[device],
            new AccessPerson(Id("@owner"), Guid.Empty, null, "Ana", null, StaffRole.Owner, SignInMethod.Pin, false, false, false, false));
        return await run(scope.ServiceProvider);
    }

    private static DateTimeOffset ReadTime(JsonNode time) =>
        DateTimeOffset.Parse(ToFullDate(time.GetValue<string>()), CultureInfo.InvariantCulture);

    private static string ToFullDate(string text) => ShortTime().IsMatch(text) ? $"{Date}{text}Z" : text;

    private static string RestoreTime(string text)
    {
        if (!FullTime().IsMatch(text))
        {
            return text;
        }

        var full = DateTimeOffset.Parse(text, CultureInfo.InvariantCulture).UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);
        return full.StartsWith(Date, StringComparison.Ordinal) ? full[Date.Length..^1] : full;
    }

    private string TranslateKey(string text) => text.StartsWith('@') ? Id(text).ToString() : ToFullDate(text);

    private async Task SeedAsync(JsonNode state, JsonObject? settings)
    {
        var data = state["business"]!;
        var businessId = Guid.CreateVersion7();
        var slug = ApiHost.Unique("escenario");
        var plan = (settings?["planStatus"] ?? data["planStatus"]).Deserialize<PlanStatus>(ApiHost.Json);
        _access = new AccessBusiness(
            businessId,
            "Elotes de ejemplo",
            slug,
            Text(data, "timezone"),
            PinEnabled: false,
            CashierCanRefund: false,
            CashierSeesDifference: true,
            new PlanState(plan, null, null, Text(data, "timezone")),
            IsPractice: plan == PlanStatus.Practice,
            OnboardingStep: 0);
        var business = new Business
        {
            Id = businessId,
            Name = Text(data, "name"),
            Slug = slug,
            Timezone = Text(data, "timezone"),
            VapidPublicKey = "publica",
            VapidPrivateKeyEncrypted = "cifrada",
            PlanStatus = plan,
            PracticeEndedAt = plan == PlanStatus.Practice ? null : Opened,
            CreatedAt = Opened,
        };

        await using var scope = _api.Services.CreateAsyncScope();
        scope.ServiceProvider.GetRequiredService<BusinessContext>().Use(businessId);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Add(business);
        SeedPeople(db, state["people"]!.AsArray());
        SeedMenu(db, state["catalog"]!);
        db.AddRange(state["suppliers"]!.AsArray().Select(supplier => new Supplier
        {
            Id = Id(Text(supplier!, "id")),
            Name = Text(supplier!, "name"),
            Kind = supplier!["kind"].Deserialize<SupplierKind>(ApiHost.Json),
        }));
        await db.SaveChangesAsync(Token);
    }

    private void SeedPeople(AppDbContext db, JsonArray people)
    {
        foreach (var role in new[] { DeviceRole.Counter, DeviceRole.Kitchen, DeviceRole.Admin })
        {
            var letter = role == DeviceRole.Counter ? "A" : null;
            var device = new Device
            {
                Name = role.ToString(),
                Role = role,
                Letter = letter,
                TokenHash = ApiHost.Unique("equipo"),
                CreatedAt = Opened,
            };
            db.Add(device);
            _devices.Add(role, new AccessDevice(device.Id, device.Name, role, letter));
        }

        foreach (var (position, person) in people.Index())
        {
            var staff = new StaffMember
            {
                Id = Id(Text(person!, "id")),
                Name = Text(person!, "name"),
                Role = person!["role"].Deserialize<StaffRole>(ApiHost.Json),
                CanRunSalesDay = person["permissions"]!.AsArray().Any(permission => permission!.GetValue<string>() == "run_sales_day"),
                CreatedAt = Opened.AddMinutes(position),
            };
            db.Add(staff);
            db.AddRange(_devices.Values.Select(device => new UserSession
            {
                StaffMemberId = staff.Id,
                DeviceId = device.Id,
                Method = SignInMethod.Pin,
                TokenHash = ApiHost.Unique("sesion"),
                CreatedAt = Opened,
                ExpiresAt = Opened.AddDays(90),
            }));
        }
    }

    private void SeedMenu(AppDbContext db, JsonNode catalog)
    {
        foreach (var (position, category) in catalog["categories"]!.AsArray().Index())
        {
            db.Add(new Category
            {
                Id = Id(Text(category!, "id")),
                Name = Text(category!, "name"),
                ArtKey = Text(category!, "artKey"),
                SortOrder = position,
            });
        }

        foreach (var optionGroup in catalog["optionGroups"]!.AsArray())
        {
            var groupId = Id(Text(optionGroup!, "id"));
            db.Add(new OptionGroup
            {
                Id = groupId,
                Name = Text(optionGroup!, "name"),
                Kind = optionGroup!["kind"].Deserialize<OptionGroupKind>(ApiHost.Json),
                MinSelect = optionGroup["minSelect"]!.GetValue<int>(),
                MaxSelect = optionGroup["maxSelect"]!.GetValue<int>(),
            });
            db.AddRange(optionGroup["options"]!.AsArray().Index().Select(entry => new OptionItem
            {
                Id = Id(Text(entry.Item!, "id")),
                OptionGroupId = groupId,
                Name = Text(entry.Item!, "name"),
                PriceDelta = entry.Item!["priceDelta"]!.GetValue<decimal>(),
                IsDefault = entry.Item["isDefault"]!.GetValue<bool>(),
                SortOrder = entry.Index,
            }));
        }

        foreach (var (position, product) in catalog["products"]!.AsArray().Index())
        {
            var productId = Id(Text(product!, "id"));
            db.Add(new Product
            {
                Id = productId,
                CategoryId = Id(Text(product!, "categoryId")),
                Name = Text(product!, "name"),
                BasePrice = product!["basePrice"]!.GetValue<decimal>(),
                SortOrder = position,
            });
            db.AddRange(product["optionGroupIds"]!.AsArray().Index().Select(entry => new ProductOptionGroup
            {
                ProductId = productId,
                OptionGroupId = Id(entry.Item!.GetValue<string>()),
                SortOrder = entry.Index,
            }));
        }
    }

    private static string Text(JsonNode node, string property) => node[property]!.GetValue<string>();

    [GeneratedRegex(@"^\d{2}:\d{2}:\d{2}$")]
    private static partial Regex ShortTime();

    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}T")]
    private static partial Regex FullTime();
}
