using System.Net;
using System.Net.Http.Json;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Schedules;

public sealed class ShiftTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static readonly DateOnly Monday = StoreClock.MondayOf(DateOnly.FromDateTime(DateTime.UtcNow)).AddDays(7);
    private static readonly TimeOnly Five = new(17, 0);
    private static readonly TimeOnly One = new(1, 0);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Un_turno_se_anota_en_varios_dias_y_puede_terminar_al_dia_siguiente()
    {
        using var store = await TestStore.CreateAsync(api);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, AddAsync(store, [Monday, Monday.AddDays(6)], Five, One));

        var week = await ReadAsync(store, Monday.AddDays(3));
        Assert.Equal((Monday, false), (week.Week, week.CanCopy));
        Assert.Equal(
            [(Monday, Five, One, 480), (Monday.AddDays(6), Five, One, 480)],
            week.Shifts.Select(shift => (shift.Date, shift.StartsAt, shift.EndsAt, shift.Minutes)));
        Assert.Contains(week.People, person => person.Id == store.CashierId);

        // Lo que toca trabajar aparece junto a lo trabajado.
        var attendance = await ApiHost.ReadAsync<AttendanceWeek>(store.Owner.GetAsync($"/api/admin/attendance?week={Monday:yyyy-MM-dd}", Token));
        Assert.Equal((0, 960), attendance.People.Where(person => person.Id == store.CashierId).Select(person => (person.WorkedMinutes, person.ScheduledMinutes)).Single());
    }

    [Fact]
    public async Task Una_persona_no_tiene_dos_turnos_a_la_misma_hora()
    {
        using var store = await TestStore.CreateAsync(api);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, AddAsync(store, [Monday], Five, One));

        // El martes de madrugada todavía es el turno del lunes. Si uno de los días se encima, no se guarda ninguno.
        Assert.Equal("overlap", await ApiHost.ExpectAsync(HttpStatusCode.Conflict, AddAsync(store, [Monday.AddDays(1), Monday.AddDays(3)], new TimeOnly(0, 30), Five)));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, AddAsync(store, [Monday.AddDays(1)], One, Five));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, AddAsync(store, [Monday], Five, One, store.OwnerId));

        var shifts = (await ReadAsync(store, Monday)).Shifts;
        Assert.Equal(3, shifts.Count);
        var tuesday = shifts.Single(shift => shift.Date == Monday.AddDays(1));
        Assert.Equal("overlap", await ApiHost.ExpectAsync(HttpStatusCode.Conflict, ChangeAsync(store, tuesday.Id, Monday.AddDays(1), new TimeOnly(0, 59), Five)));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ChangeAsync(store, tuesday.Id, Monday.AddDays(2), new TimeOnly(9, 0), new TimeOnly(15, 0)));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.DeleteAsync($"/api/admin/shifts/{tuesday.Id}", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, store.Owner.DeleteAsync($"/api/admin/shifts/{tuesday.Id}", Token));
        Assert.Equal(2, (await ReadAsync(store, Monday)).Shifts.Count);
    }

    [Fact]
    public async Task Copiar_la_semana_anterior_respeta_lo_que_ya_estaba()
    {
        using var store = await TestStore.CreateAsync(api);
        var friend = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Kitchen, "7351", "Memo");
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, AddAsync(store, [Monday, Monday.AddDays(1), Monday.AddDays(6)], Five, One));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, AddAsync(store, [Monday], Five, One, friend));
        var next = Monday.AddDays(7);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, AddAsync(store, [next], new TimeOnly(18, 0), new TimeOnly(20, 0)));
        await store.EditAsync(async db => (await db.FindAsync<StaffMember>([friend], Token))!.Active = false);

        Assert.True((await ReadAsync(store, next)).CanCopy);
        Assert.Equal(new WeekCopied(2, 2), await CopyAsync(store, next));

        // Repetirlo no agrega nada.
        Assert.Equal(new WeekCopied(0, 4), await CopyAsync(store, next.AddDays(2)));
        Assert.Equal(
            [(next, new TimeOnly(18, 0)), (next.AddDays(1), Five), (next.AddDays(6), Five)],
            (await ReadAsync(store, next)).Shifts.Select(shift => (shift.Date, shift.StartsAt)));
    }

    /// <summary>En la frontera, el 14 de marzo de 2027 el reloj se adelanta una hora: el turno sigue siendo a las 5.</summary>
    [Fact]
    public async Task Copiar_conserva_la_hora_aunque_cambie_el_horario()
    {
        using var store = await TestStore.CreateAsync(api);
        var before = new DateOnly(2027, 3, 8);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, AddAsync(store, [before], Five, One));

        await CopyAsync(store, before.AddDays(7));

        var copy = Assert.Single((await ReadAsync(store, before.AddDays(7))).Shifts);
        Assert.Equal((before.AddDays(7), Five, One, 480), (copy.Date, copy.StartsAt, copy.EndsAt, copy.Minutes));
    }

    [Fact]
    public async Task Un_turno_sin_sentido_no_se_guarda()
    {
        using var store = await TestStore.CreateAsync(api);

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, AddAsync(store, [], Five, One));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, AddAsync(store, [Monday], Five, Five));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, AddAsync(store, [DateOnly.MaxValue], Five, One));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, AddAsync(store, [Monday], Five, One, Guid.CreateVersion7()));
        Assert.Equal("not_allowed", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, store.Counter.Http.GetAsync("/api/admin/shifts", Token)));
    }

    private static Task<HttpResponseMessage> AddAsync(
        TestStore store, DateOnly[] dates, TimeOnly startsAt, TimeOnly endsAt, Guid? staffId = null) =>
        store.Owner.PostAsJsonAsync("/api/admin/shifts", new AddShiftsRequest(staffId ?? store.CashierId, dates, startsAt, endsAt), ApiHost.Json, Token);

    private static Task<HttpResponseMessage> ChangeAsync(TestStore store, Guid id, DateOnly date, TimeOnly startsAt, TimeOnly endsAt) =>
        store.Owner.PutAsJsonAsync($"/api/admin/shifts/{id}", new ChangeShiftRequest(date, startsAt, endsAt), ApiHost.Json, Token);

    private static Task<WeekCopied> CopyAsync(TestStore store, DateOnly week) =>
        ApiHost.ReadAsync<WeekCopied>(store.Owner.PostAsJsonAsync("/api/admin/shifts/copy", new CopyWeekRequest(week), ApiHost.Json, Token));

    private static Task<ShiftWeek> ReadAsync(TestStore store, DateOnly week) =>
        ApiHost.ReadAsync<ShiftWeek>(store.Owner.GetAsync($"/api/admin/shifts?week={week:yyyy-MM-dd}", Token));
}
