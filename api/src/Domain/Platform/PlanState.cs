using SnackPedidos.Domain.Schedules;

namespace SnackPedidos.Domain.Platform;

/// <summary>
/// En qué va el plan de un negocio. Vencer o quedar en pausa sale de las fechas, sin que nadie tenga que cambiarlo a
/// medianoche; lo guardado solo dice si practica, si ya empezó o si nosotros lo pausamos.
/// </summary>
public sealed record PlanState(PlanStatus Recorded, DateTimeOffset? TrialEndsAt, DateTimeOffset? PaidUntil, string Timezone)
{
    /// <summary>Con cuánta anticipación se avisa al dueño.</summary>
    private static readonly TimeSpan WarningTime = TimeSpan.FromDays(3);

    /// <summary>Hasta cuándo está cubierto: lo que termine después entre la prueba y lo pagado.</summary>
    public DateTimeOffset? EndsAt =>
        Recorded == PlanStatus.Practice ? null : TrialEndsAt is null || PaidUntil > TrialEndsAt ? PaidUntil : TrialEndsAt;

    public static PlanState Of(Business business) =>
        new(business.PlanStatus, business.TrialEndsAt, business.PaidUntil, business.Timezone);

    public PlanStatus StatusAt(DateTimeOffset at, PlanTerms terms)
    {
        if (Recorded is PlanStatus.Practice or PlanStatus.Suspended || EndsAt is not { } end)
        {
            return Recorded;
        }

        if (at < end)
        {
            return PaidUntil is null ? PlanStatus.Trial : PlanStatus.Active;
        }

        return at < PausesAt(terms) ? PlanStatus.PastDue : PlanStatus.Suspended;
    }

    /// <summary>Después de los días de gracia ya no se abre un día nuevo.</summary>
    public DateTimeOffset? PausesAt(PlanTerms terms) =>
        EndsAt is { } end ? StartOfDay(Clock.DateOf(end).AddDays(terms.GraceDays)) : null;

    public bool EndsSoonAt(DateTimeOffset at) => EndsAt is { } end && at < end && end - at <= WarningTime;

    /// <summary>El último día cubierto, completo.</summary>
    public DateOnly? LastDay => EndsAt is { } end ? Clock.DateOf(end.AddMinutes(-1)) : null;

    /// <summary>Cuando termina ese día en la ciudad del negocio.</summary>
    public DateTimeOffset EndOf(DateOnly day) => StartOfDay(day.AddDays(1));

    public DateOnly DateOf(DateTimeOffset at) => Clock.DateOf(at);

    private StoreClock Clock => new(Timezone);

    private DateTimeOffset StartOfDay(DateOnly day) => Clock.At(day, TimeOnly.MinValue);
}
