using System.Globalization;
using SnackPedidos.Domain.Schedules;

namespace SnackPedidos.Tests.Schedules;

/// <summary>Cuentas de horas en Matamoros, que cambia de horario en marzo y en noviembre igual que Texas.</summary>
public sealed class ScheduleRuleTests
{
    private static readonly StoreClock Border = new("America/Matamoros");

    [Theory]
    [InlineData("2026-12-26", "17:00", "01:30", 510)]
    [InlineData("2026-12-26", "17:00", "23:00", 360)]
    [InlineData("2026-12-26", "18:00", "00:00", 360)]

    // En otoño el reloj repite una hora y en primavera se salta otra: se cuenta lo que de verdad pasó.
    [InlineData("2026-10-31", "22:00", "06:00", 540)]
    [InlineData("2027-03-13", "22:00", "06:00", 420)]
    public void Un_turno_que_cruza_la_medianoche_dura_lo_que_dura(string date, string from, string to, int minutes)
    {
        var (start, end) = Border.Between(Date(date), Time(from), Time(to));

        Assert.Equal(minutes, AttendanceRules.WorkedMinutes(start, end));
        Assert.Equal((Date(date), Time(from), Time(to)), (Border.DateOf(start), Border.TimeOf(start), Border.TimeOf(end)));
    }

    [Fact]
    public void Una_hora_que_no_existe_o_que_se_repite_no_truena()
    {
        Assert.Equal(At("2027-03-14T08:30:00Z"), Border.At(Date("2027-03-14"), Time("02:30")));
        Assert.Equal(At("2026-11-01T06:30:00Z"), Border.At(Date("2026-11-01"), Time("01:30")));
    }

    [Theory]
    [InlineData("2026-12-21", "2026-12-21")]
    [InlineData("2026-12-26", "2026-12-21")]
    [InlineData("2026-12-27", "2026-12-21")]
    [InlineData("2027-01-01", "2026-12-28")]
    public void La_semana_empieza_en_lunes(string date, string monday) => Assert.Equal(Date(monday), StoreClock.MondayOf(Date(date)));

    [Theory]
    [InlineData("5 17:00-02:00, 6 01:00-05:00", true)]
    [InlineData("5 17:00-02:00, 6 02:00-05:00", false)]
    [InlineData("6 17:00-01:00, 0 00:30-05:00", true)]
    [InlineData("6 17:00-01:00, 0 17:00-23:00", false)]
    [InlineData("1 09:00-13:00, 1 12:00-20:00", true)]
    [InlineData("1 09:00-13:00, 1 17:00-23:00", false)]
    [InlineData("1 00:00-00:00, 2 00:00-00:00", false)]
    [InlineData("1 08:00-08:00, 2 07:00-09:00", true)]
    public void Se_sabe_si_dos_horarios_se_enciman(string week, bool overlap) => Assert.Equal(overlap, OpeningRules.HaveOverlap(Week(week)));

    /// <summary>Viernes y sábado de 5 p.m. a 1 a.m.; domingo de 9 a.m. a 1 p.m. El 26 de diciembre de 2026 es sábado.</summary>
    [Theory]
    [InlineData("2026-12-27T01:00:00Z", "2026-12-26T23:00:00Z", "2026-12-27T07:00:00Z")]
    [InlineData("2026-12-27T06:59:00Z", "2026-12-26T23:00:00Z", "2026-12-27T07:00:00Z")]
    [InlineData("2026-12-27T07:00:00Z", "2026-12-27T15:00:00Z", "2026-12-27T19:00:00Z")]
    [InlineData("2026-12-27T20:00:00Z", "2027-01-01T23:00:00Z", "2027-01-02T07:00:00Z")]
    public void El_cliente_ve_lo_que_sigue_aunque_haya_abierto_ayer(string now, string opensAt, string closesAt)
    {
        var next = OpeningRules.Upcoming(Week("5 17:00-01:00, 6 17:00-01:00, 0 09:00-13:00"), [], Border, At(now), 8)[0];

        Assert.Equal(new Opening(At(opensAt), At(closesAt)), next);
    }

    [Fact]
    public void Un_dia_especial_manda_sobre_el_de_la_semana()
    {
        var week = Week("4 17:00-23:00, 5 17:00-23:00, 6 17:00-23:00");
        SpecialOpening[] special = [new(Date("2026-12-31"), new OpeningRange(Time("12:00"), Time("16:00"))), new(Date("2027-01-01"), null)];

        var upcoming = OpeningRules.Upcoming(week, special, Border, At("2026-12-30T12:00:00Z"), 5);

        Assert.Equal(
            [
                new Opening(At("2026-12-31T18:00:00Z"), At("2026-12-31T22:00:00Z")),
                new Opening(At("2027-01-02T23:00:00Z"), At("2027-01-03T05:00:00Z")),
            ],
            upcoming);
    }

    [Fact]
    public void Quien_nunca_cierra_aparece_abierto_de_corrido()
    {
        var week = Enumerable.Range(0, 7).Select(day => new WeekdayRange((DayOfWeek)day, new OpeningRange(TimeOnly.MinValue, TimeOnly.MinValue)));

        var opening = Assert.Single(OpeningRules.Upcoming([.. week], [], Border, At("2026-12-26T12:00:00Z"), 8));

        Assert.True(opening.ClosesAt - opening.OpensAt > TimeSpan.FromDays(8));
    }

    private static List<WeekdayRange> Week(string text) =>
    [
        .. text.Split(", ").Select(entry => entry.Split(' ', '-')).Select(part => new WeekdayRange(
            Enum.Parse<DayOfWeek>(part[0]), new OpeningRange(Time(part[1]), Time(part[2])))),
    ];

    private static DateOnly Date(string text) => DateOnly.Parse(text, CultureInfo.InvariantCulture);

    private static TimeOnly Time(string text) => TimeOnly.Parse(text, CultureInfo.InvariantCulture);

    private static DateTimeOffset At(string text) => DateTimeOffset.Parse(text, CultureInfo.InvariantCulture);
}
