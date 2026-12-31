using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Commands;

/// <summary>Todo lo que necesita un comando mientras se aplica: quién, desde dónde, cuándo y en qué revisión.</summary>
public sealed class CommandScope(
    AppDbContext db,
    Business business,
    AccessDevice device,
    StaffMember person,
    DateTimeOffset at,
    long revision,
    string type,
    bool justConfirmed,
    PlanTerms terms)
{
    /// <summary>Margen entre el reloj del equipo y el del servidor.</summary>
    private static readonly TimeSpan ClockTolerance = TimeSpan.FromMinutes(2);

    // Quien acaba de poner su PIN en esta misma petición no necesita tener su sesión abierta.
    private bool? _wasSignedIn = justConfirmed ? true : null;

    public AppDbContext Db => db;

    public Business Business => business;

    /// <summary>Cómo estaba el plan cuando se hizo el cambio.</summary>
    public PlanStatus PlanStatus => PlanState.Of(business).StatusAt(at, terms);

    public StaffMember Person => person;

    public DateTimeOffset At => at;

    public long Revision => revision;

    public AccessDevice Device => device;

    public Guid? OrderId { get; private set; }

    /// <summary>Número definitivo del pedido, que puede no ser el que propuso la tableta.</summary>
    public int? Folio { get; set; }

    public bool CatalogChanged { get; set; }

    /// <summary>Pedidos de la app que se contestaron aquí: hay que decírselo a cada cliente.</summary>
    public HashSet<Guid> AnsweredPickups { get; } = [];

    /// <summary>Insumos que se acaban de comprar: si ya hay suficiente, su aviso termina.</summary>
    public IReadOnlyCollection<Guid> Restocked { get; set; } = [];

    /// <summary>
    /// El puesto decide lo que puede. Lo delicado exige además que esa persona tuviera su sesión abierta en este equipo a
    /// esa hora: así nadie devuelve dinero a nombre de otro con solo mandar su identificador.
    /// </summary>
    public async Task<bool> AllowsAsync(Permission permission, CancellationToken cancellationToken) =>
        RolePermissions.Allows(
            person.Role, permission, new CashierGrants(business.CashierCanRefund, business.CashierSeesDifference, person.CanRunSalesDay))
        && (DevicePermissions.Allows(device.Role, permission) || await WasSignedInAsync(cancellationToken));

    /// <summary>Quien responde por un cobro o por un movimiento de caja, con la constancia de si entró en este equipo.</summary>
    public async Task<Actor> GetActorAsync(CancellationToken cancellationToken) =>
        new(person.Id, device.Id, await WasSignedInAsync(cancellationToken), at);

    public async Task<bool> WasSignedInAsync(CancellationToken cancellationToken)
    {
        var earliest = at - ClockTolerance;
        var latest = at + ClockTolerance;
        return _wasSignedIn ??= await db.Set<UserSession>().AnyAsync(
            session => session.DeviceId == device.Id
                && session.StaffMemberId == person.Id
                && session.CreatedAt <= latest
                && (session.RevokedAt == null || session.RevokedAt >= earliest),
            cancellationToken);
    }

    public Task<SalesDay?> FindOpenDayAsync(CancellationToken cancellationToken) =>
        db.Set<SalesDay>().SingleOrDefaultAsync(day => day.ClosedAt == null, cancellationToken);

    /// <summary>Aplica un cambio a un pedido y deja constancia en su historial.</summary>
    public async Task<Rejection?> ChangeOrderAsync(
        Guid orderId, Func<OrderTicket, Rejection?> change, Func<OrderTicket, string> summary, CancellationToken cancellationToken)
    {
        if (await TicketStore.FindAsync(db, orderId, cancellationToken) is not { } ticket)
        {
            return Rejections.OrderNotFound;
        }

        if (change(ticket) is { } rejection)
        {
            return rejection;
        }

        Save(ticket, summary);
        return null;
    }

    public void Save(OrderTicket ticket, Func<OrderTicket, string> summary)
    {
        TicketStore.Track(db, ticket);

        // Repetir algo que ya estaba hecho no es un movimiento nuevo.
        if (db.ChangeTracker.HasChanges())
        {
            db.Add(new OrderEvent
            {
                OrderId = ticket.Order.Id,
                Type = type,
                Summary = summary(ticket),
                StaffMemberId = person.Id,
                DeviceId = device.Id,
                CreatedAt = at,
            });
        }

        // Aunque nada cambie: quien mandó un toque atrasado necesita recibir cómo quedó el pedido.
        ticket.Order.Revision = revision;
        OrderId = ticket.Order.Id;
    }
}
