using Microsoft.Extensions.Configuration;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Platform;

namespace SnackPedidos.Tests.Platform;

/// <summary>Vencer y quedar en pausa salen de las fechas, en la hora de la ciudad del negocio.</summary>
public sealed class PlanStateTests
{
    private static readonly PlanTerms Terms = new(299, 15, 5);

    // Termina el 15 de enero completo en Matamoros: medianoche del 16, seis de la mañana en UTC.
    private static readonly DateTimeOffset End = new(2027, 1, 16, 6, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("2027-01-16T05:59:00Z", PlanStatus.Trial, PlanStatus.Active)]
    [InlineData("2027-01-16T06:00:00Z", PlanStatus.PastDue, PlanStatus.PastDue)]
    [InlineData("2027-01-21T05:59:00Z", PlanStatus.PastDue, PlanStatus.PastDue)]
    [InlineData("2027-01-21T06:00:00Z", PlanStatus.Suspended, PlanStatus.Suspended)]
    public void Hay_cinco_dias_de_gracia_completos(string at, PlanStatus trial, PlanStatus paid)
    {
        var now = DateTimeOffset.Parse(at, System.Globalization.CultureInfo.InvariantCulture);

        Assert.Equal(trial, New(PlanStatus.Trial, trialEnd: End).StatusAt(now, Terms));
        Assert.Equal(paid, New(PlanStatus.Active, paidUntil: End).StatusAt(now, Terms));
        Assert.Equal(paid, New(PlanStatus.Active, trialEnd: End.AddDays(-20), paidUntil: End).StatusAt(now, Terms));
    }

    [Fact]
    public void Dice_el_ultimo_dia_cubierto_y_el_de_la_pausa()
    {
        var plan = New(PlanStatus.Trial, trialEnd: End);

        Assert.Equal(new DateOnly(2027, 1, 15), plan.LastDay);
        Assert.Equal(new DateOnly(2027, 1, 21), plan.DateOf(plan.PausesAt(Terms)!.Value));
        Assert.False(plan.EndsSoonAt(End.AddDays(-3).AddMinutes(-1)));
        Assert.True(plan.EndsSoonAt(End.AddDays(-3)));
        Assert.False(plan.EndsSoonAt(End));
    }

    [Fact]
    public void Pagar_antes_de_que_termine_la_prueba_no_quita_dias_de_prueba()
    {
        var plan = New(PlanStatus.Active, trialEnd: End, paidUntil: End.AddDays(-10));

        Assert.Equal(End, plan.EndsAt);
        Assert.Equal(PlanStatus.Active, plan.StatusAt(End.AddDays(-5), Terms));
    }

    [Fact]
    public void La_practica_no_vence_y_una_pausa_nuestra_no_depende_de_fechas()
    {
        Assert.Equal(PlanStatus.Practice, New(PlanStatus.Practice).StatusAt(End.AddYears(2), Terms));
        Assert.Null(New(PlanStatus.Practice, paidUntil: End).EndsAt);
        Assert.Equal(PlanStatus.Suspended, New(PlanStatus.Suspended, paidUntil: End).StatusAt(End.AddDays(-9), Terms));
    }

    [Fact]
    public void El_precio_y_los_dias_se_pueden_cambiar_y_lo_mal_escrito_se_dice()
    {
        var problems = new List<string>();

        Assert.Equal(Terms, PlanSettings.Read(Configure(), problems));
        Assert.Equal(new PlanTerms(349.50m, 30, 0), PlanSettings.Read(Configure(("MonthlyPriceMxn", "349.50"), ("TrialDays", "30"), ("GraceDays", "0")), problems));
        Assert.Empty(problems);

        PlanSettings.Read(Configure(("MonthlyPriceMxn", "$299"), ("TrialDays", "0"), ("GraceDays", "2.5")), problems);
        Assert.Equal(3, problems.Count);
        Assert.Contains("Plan__TrialDays", problems[1], StringComparison.Ordinal);
    }

    private static PlanState New(PlanStatus recorded, DateTimeOffset? trialEnd = null, DateTimeOffset? paidUntil = null) =>
        new(recorded, trialEnd, paidUntil, "America/Matamoros");

    private static IConfiguration Configure(params (string Name, string Value)[] values) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(values.Select(value => KeyValuePair.Create($"Plan:{value.Name}", (string?)value.Value)))
            .Build();
}
