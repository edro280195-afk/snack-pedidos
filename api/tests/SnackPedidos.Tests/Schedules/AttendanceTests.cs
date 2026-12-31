using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Schedules;

public sealed class AttendanceTests(ApiHost api) : IClassFixture<ApiHost>
{
    private const string FriendPin = "7351";
    private static readonly StoreClock Clock = new("America/Matamoros");

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>Sábado de hace dos semanas o más, para que las horas siempre hayan pasado ya.</summary>
    private static DateOnly Saturday => StoreClock.MondayOf(Clock.DateOf(DateTimeOffset.UtcNow)).AddDays(-9);

    [Fact]
    public async Task Cada_quien_registra_su_hora_con_su_PIN_sin_sacar_a_quien_esta_vendiendo()
    {
        using var store = await TestStore.CreateAsync(api);
        var friend = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Kitchen, FriendPin, "Memo");

        var entered = await ApiHost.ReadAsync<AttendanceReceipt>(MarkAsync(store.Counter.Http, friend, AttendanceKind.In));

        Assert.Null(entered.Minutes);
        Assert.Equal(store.CashierId, (await ApiHost.MeAsync(store.Counter.Http)).Person!.Id);
        Assert.NotNull(await CheckedInAtAsync(store, friend));
        // La semana de la entrada, por si las pruebas corren justo cuando empieza el lunes.
        var working = Assert.Single((await PersonAsync(store, friend, Clock.DateOf(entered.CheckInAt))).Entries);
        Assert.Equal((AttendanceState.Working, false, null), (working.State, working.Unconfirmed, working.Minutes));

        var left = await ApiHost.ReadAsync<AttendanceReceipt>(MarkAsync(store.Counter.Http, friend, AttendanceKind.Out));

        Assert.Equal(entered.CheckInAt, left.CheckInAt);
        // Cuentan los minutos que se ven en pantalla: si las pruebas corren justo al cambiar de minuto, ya es uno.
        Assert.InRange(left.Minutes!.Value, 0, 1);
        Assert.Null(await CheckedInAtAsync(store, friend));
        Assert.Equal("not_checked_in", await ApiHost.ExpectAsync(HttpStatusCode.Conflict, MarkAsync(store.Counter.Http, friend, AttendanceKind.Out)));
    }

    [Fact]
    public async Task Repetir_el_mismo_registro_no_lo_hace_dos_veces()
    {
        using var store = await TestStore.CreateAsync(api);
        var request = new MarkAttendanceRequest(Guid.CreateVersion7(), Guid.CreateVersion7(), store.CashierId, AttendanceKind.In, ApiHost.Pin);

        var first = await ApiHost.ReadAsync<AttendanceReceipt>(PostAsync(store.Counter.Http, request));
        var again = await ApiHost.ReadAsync<AttendanceReceipt>(PostAsync(store.Counter.Http, request));

        Assert.Equal(first, again);
        Assert.Single((await PersonAsync(store, store.CashierId, Clock.DateOf(first.CheckInAt))).Entries);
        Assert.Equal("already_checked_in", await ApiHost.ExpectAsync(
            HttpStatusCode.Conflict, MarkAsync(store.Counter.Http, store.CashierId, AttendanceKind.In, ApiHost.Pin)));
    }

    [Fact]
    public async Task Sin_PIN_ni_contrasena_correctos_no_se_registra_nada()
    {
        using var store = await TestStore.CreateAsync(api);
        var friend = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Kitchen, FriendPin, "Memo");
        var (manager, _, password) = await api.HireAsync(store.Owner, StaffRole.Manager);
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);

        Assert.Equal("wrong_pin", await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, MarkAsync(kitchen.Http, friend, AttendanceKind.In, "0000")));
        Assert.Equal("wrong_password", await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, PostAsync(
            kitchen.Http, new MarkAttendanceRequest(Guid.CreateVersion7(), Guid.CreateVersion7(), friend, AttendanceKind.In))));
        Assert.Equal("wrong_password", await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, PostAsync(
            kitchen.Http, new MarkAttendanceRequest(Guid.CreateVersion7(), Guid.CreateVersion7(), manager, AttendanceKind.In, Password: "Otra-cosa-1"))));
        Assert.Equal(0, await store.QueryAsync(db => db.Set<Attendance>().CountAsync(Token)));

        // Quien no usa PIN registra su hora con su contraseña.
        await ApiHost.ExpectAsync(HttpStatusCode.OK, PostAsync(
            kitchen.Http, new MarkAttendanceRequest(Guid.CreateVersion7(), Guid.CreateVersion7(), manager, AttendanceKind.In, Password: password)));
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, PostAsync(
            store.Owner, new MarkAttendanceRequest(Guid.CreateVersion7(), Guid.CreateVersion7(), friend, AttendanceKind.In, FriendPin)));
    }

    /// <summary>Sábado de 5:02 p.m. a 1:32 a.m. y domingo de 5 a 11 p.m.: 8 h 30 min + 6 h = 870 minutos, hechos a mano.</summary>
    [Fact]
    public async Task Un_turno_que_cruza_la_medianoche_suma_bien_sus_horas()
    {
        using var store = await TestStore.CreateAsync(api);
        await AddAsync(store, Saturday, "17:02", "01:32");
        await AddAsync(store, Saturday.AddDays(1), "17:00", "23:00");

        // El lunes a la medianoche ya es otra semana.
        await AddAsync(store, Saturday.AddDays(2), "00:00", "02:00");

        var person = await PersonAsync(store, store.CashierId, Saturday);

        Assert.Equal(870, person.WorkedMinutes);
        Assert.Equal([510, 360], person.Entries.Select(entry => entry.Minutes!.Value));
        Assert.Equal([Saturday, Saturday.AddDays(1)], person.Entries.Select(entry => entry.Date));
        Assert.Equal(120, (await PersonAsync(store, store.CashierId, Saturday.AddDays(2))).WorkedMinutes);
    }

    [Fact]
    public async Task Una_correccion_conserva_el_valor_anterior_y_quien_la_hizo()
    {
        using var store = await TestStore.CreateAsync(api);
        var id = await AddAsync(store, Saturday, "17:02", "01:32");
        var original = Clock.Between(Saturday, new TimeOnly(17, 2), new TimeOnly(1, 32));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, CorrectAsync(store, id, Saturday, "16:30", "01:32"));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, CorrectAsync(store, id, Saturday, "16:30", "02:00"));

        // Guardar sin cambiar nada no es una corrección.
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, CorrectAsync(store, id, Saturday, "16:30", "02:00"));

        var entry = Assert.Single((await PersonAsync(store, store.CashierId, Saturday)).Entries);
        Assert.Equal(570, entry.Minutes);
        Assert.Equal(
            [
                (AttendanceCorrectionKind.Changed, "Ana", Clock.At(Saturday, new TimeOnly(16, 30)), original.End),
                (AttendanceCorrectionKind.Changed, "Ana", original.Start, original.End),
            ],
            entry.Corrections.Select(correction =>
                (correction.Kind, correction.By, correction.PreviousCheckInAt!.Value, correction.PreviousCheckOutAt!.Value)));
    }

    [Fact]
    public async Task Al_corregir_una_hora_la_otra_se_queda_con_sus_segundos()
    {
        using var store = await TestStore.CreateAsync(api);
        var checkInAt = Clock.At(Saturday, new TimeOnly(17, 2)).AddSeconds(41);
        var attendance = new Attendance { StaffMemberId = store.CashierId, CheckInAt = checkInAt, CheckInConfirmed = true, MissingCheckOut = true };
        await store.EditAsync(db => Task.FromResult(db.Add(attendance)));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, CorrectAsync(store, attendance.Id, Saturday, "17:02", "23:00"));

        var entry = Assert.Single((await PersonAsync(store, store.CashierId, Saturday)).Entries);
        Assert.Equal((checkInAt, AttendanceState.Done, 358), (entry.CheckInAt, entry.State, entry.Minutes));
        Assert.Null(Assert.Single(entry.Corrections).PreviousCheckOutAt);
    }

    [Fact]
    public async Task Lo_que_agrega_o_quita_el_dueno_queda_a_la_vista()
    {
        using var store = await TestStore.CreateAsync(api);
        var added = await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PostAsJsonAsync(
            "/api/admin/attendance", new AddAttendanceRequest(store.CashierId, Saturday, new TimeOnly(17, 0), new TimeOnly(0, 0)), ApiHost.Json, Token));
        Assert.Null(added);
        var entry = Assert.Single((await PersonAsync(store, store.CashierId, Saturday)).Entries);
        Assert.Equal((420, AttendanceCorrectionKind.Added), (entry.Minutes!.Value, Assert.Single(entry.Corrections).Kind));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.DeleteAsync($"/api/admin/attendance/{entry.Id}", Token));

        var person = await PersonAsync(store, store.CashierId, Saturday);
        var removed = Assert.Single(person.Entries);
        Assert.Equal((0, AttendanceState.Removed), (person.WorkedMinutes, removed.State));
        Assert.Equal([AttendanceCorrectionKind.Removed, AttendanceCorrectionKind.Added], removed.Corrections.Select(correction => correction.Kind));
        Assert.Equal(entry.CheckOutAt, removed.Corrections[0].PreviousCheckOutAt);

        // Ya quitada no se cambia, y su lugar queda libre.
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, CorrectAsync(store, entry.Id, Saturday, "10:00", "11:00"));
        await AddAsync(store, Saturday, "18:00", "19:00");
    }

    [Fact]
    public async Task La_base_no_deja_borrar_asistencias_ni_retocar_correcciones()
    {
        using var store = await TestStore.CreateAsync(api);
        var id = await AddAsync(store, Saturday, "17:00", "23:00");
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, CorrectAsync(store, id, Saturday, "17:00", "23:30"));

        foreach (var sql in new[] { "DELETE FROM attendance", "DELETE FROM attendance_correction", "UPDATE attendance_correction SET corrected_at = now()" })
        {
            var error = await Assert.ThrowsAsync<PostgresException>(() => store.QueryAsync(db => db.Database.ExecuteSqlRawAsync(sql, Token)));
            Assert.Equal(PostgresErrorCodes.InsufficientPrivilege, error.SqlState);
        }
    }

    [Fact]
    public async Task Si_olvida_su_salida_puede_entrar_otra_vez_y_el_dueno_la_completa()
    {
        using var store = await TestStore.CreateAsync(api);
        var forgotten = new Attendance { StaffMemberId = store.CashierId, CheckInAt = DateTimeOffset.UtcNow.AddHours(-17), CheckInConfirmed = true };
        await store.EditAsync(db => Task.FromResult(db.Add(forgotten)));
        var date = Clock.DateOf(forgotten.CheckInAt);

        Assert.Equal("not_checked_in", await ApiHost.ExpectAsync(
            HttpStatusCode.Conflict, MarkAsync(store.Counter.Http, store.CashierId, AttendanceKind.Out, ApiHost.Pin)));
        Assert.Equal(AttendanceState.MissingCheckOut, (await FindAsync(store, forgotten.Id, date)).State);
        await ApiHost.ExpectAsync(HttpStatusCode.OK, MarkAsync(store.Counter.Http, store.CashierId, AttendanceKind.In, ApiHost.Pin));

        var missing = await FindAsync(store, forgotten.Id, date);
        Assert.Equal((AttendanceState.MissingCheckOut, null), (missing.State, missing.Minutes));

        var checkOutAt = forgotten.CheckInAt.AddHours(8);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PutAsJsonAsync(
            $"/api/admin/attendance/{forgotten.Id}",
            new CorrectAttendanceRequest(date, Clock.TimeOf(forgotten.CheckInAt), Clock.TimeOf(checkOutAt)),
            ApiHost.Json,
            Token));
        var completed = await FindAsync(store, forgotten.Id, date);
        Assert.Equal((AttendanceState.Done, 480), (completed.State, completed.Minutes));
    }

    [Fact]
    public async Task No_se_aceptan_horas_imposibles()
    {
        using var store = await TestStore.CreateAsync(api);
        var id = await AddAsync(store, Saturday, "17:00", "23:00");
        await AddAsync(store, Saturday, "10:00", "14:00");

        // Se tocan sin encimarse.
        await AddAsync(store, Saturday, "14:00", "17:00");

        Assert.Equal("overlap", await ApiHost.ExpectAsync(HttpStatusCode.Conflict, CorrectAsync(store, id, Saturday, "16:59", "23:00")));
        Assert.Equal("invalid", await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, CorrectAsync(store, id, Saturday, "17:00", "17:00")));
        Assert.Equal("invalid", await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, CorrectAsync(store, id, Saturday, "17:00", null)));
        Assert.Equal("invalid", await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, CorrectAsync(store, id, Saturday.AddDays(30), "17:00", "18:00")));
        Assert.Equal("invalid", await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, CorrectAsync(store, id, new DateOnly(1, 1, 1), "17:00", "18:00")));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, store.Owner.GetAsync("/api/admin/attendance?week=9999-12-31", Token));
        Assert.Equal(360, (await FindAsync(store, id, Saturday)).Minutes);
    }

    [Fact]
    public async Task Lo_que_se_registra_sin_internet_se_acepta_y_queda_sin_confirmar()
    {
        using var store = await TestStore.CreateAsync(api);
        var friend = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Kitchen, FriendPin, "Memo");
        var today = Clock.DateOf(DateTimeOffset.UtcNow);
        await store.Counter.ApplyAsync(friend, "attendance.mark", new { attendanceId = Guid.CreateVersion7(), kind = "in", offline = true });
        await store.Counter.ApplyAsync(store.CashierId, "attendance.mark", new { attendanceId = Guid.CreateVersion7(), kind = "in", offline = true });

        Assert.True(Assert.Single((await PersonAsync(store, friend, today)).Entries).Unconfirmed);

        // La cajera sí tenía su sesión abierta en esa tableta.
        Assert.False(Assert.Single((await PersonAsync(store, store.CashierId, today)).Entries).Unconfirmed);
    }

    [Fact]
    public async Task El_encargado_ve_las_horas_pero_solo_el_dueno_las_corrige()
    {
        using var store = await TestStore.CreateAsync(api);
        var id = await AddAsync(store, Saturday, "17:00", "23:00");
        var (_, username, password) = await api.HireAsync(store.Owner, StaffRole.Manager);
        using var manager = await api.SignInAsync(username, password);

        await ApiHost.ExpectAsync(HttpStatusCode.OK, manager.GetAsync("/api/admin/attendance", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.OK, manager.GetAsync("/api/admin/shifts", Token));
        Assert.Equal("not_allowed", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, manager.DeleteAsync($"/api/admin/attendance/{id}", Token)));
        Assert.Equal("not_allowed", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, store.Counter.Http.GetAsync("/api/admin/attendance", Token)));
    }

    private static Task<HttpResponseMessage> PostAsync(HttpClient browser, MarkAttendanceRequest request) =>
        browser.PostAsJsonAsync("/api/device/attendance", request, ApiHost.Json, Token);

    private static Task<HttpResponseMessage> MarkAsync(HttpClient browser, Guid staffId, AttendanceKind kind, string pin = FriendPin) =>
        PostAsync(browser, new MarkAttendanceRequest(Guid.CreateVersion7(), Guid.CreateVersion7(), staffId, kind, pin));

    private static Task<HttpResponseMessage> CorrectAsync(TestStore store, Guid id, DateOnly date, string from, string? to) =>
        store.Owner.PutAsJsonAsync(
            $"/api/admin/attendance/{id}", new CorrectAttendanceRequest(date, Time(from), to is null ? null : Time(to)), ApiHost.Json, Token);

    /// <summary>Como si la cajera la hubiera registrado aquel día.</summary>
    private static async Task<Guid> AddAsync(TestStore store, DateOnly date, string from, string to)
    {
        var (start, end) = Clock.Between(date, Time(from), Time(to));
        var attendance = new Attendance
        {
            StaffMemberId = store.CashierId,
            CheckInAt = start,
            CheckInConfirmed = true,
            CheckOutAt = end,
            CheckOutConfirmed = true,
        };
        await store.EditAsync(db => Task.FromResult(db.Add(attendance)));
        return attendance.Id;
    }

    private static async Task<PersonAttendance> PersonAsync(TestStore store, Guid staffId, DateOnly? week = null)
    {
        var path = week is { } date ? $"/api/admin/attendance?week={date:yyyy-MM-dd}" : "/api/admin/attendance";
        var page = await ApiHost.ReadAsync<AttendanceWeek>(store.Owner.GetAsync(path, Token));
        return page.People.Single(person => person.Id == staffId);
    }

    private static async Task<AttendanceEntry> FindAsync(TestStore store, Guid id, DateOnly week) =>
        (await PersonAsync(store, store.CashierId, week)).Entries.Single(entry => entry.Id == id);

    private static async Task<JsonNode?> CheckedInAtAsync(TestStore store, Guid staffId) =>
        (await store.Counter.StateAsync())["people"]!.AsArray().Single(person => person!["id"]!.GetValue<Guid>() == staffId)!["checkedInAt"];

    private static TimeOnly Time(string text) => TimeOnly.ParseExact(text, "HH:mm", System.Globalization.CultureInfo.InvariantCulture);
}
