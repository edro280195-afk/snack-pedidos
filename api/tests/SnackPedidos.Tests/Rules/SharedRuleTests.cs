using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using SnackPedidos.Api.Commands;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Rules;

/// <summary>Reglas sueltas que el servidor y la tableta calculan por separado.</summary>
public sealed class SharedRuleTests
{
    public static TheoryData<string> CashCases => Names("cash.json");

    public static TheoryData<string> PriceCases => Names("prices.json");

    public static TheoryData<string> WorkedTimeCases => Names("worked-time.json");

    [Fact]
    public void Hay_veinte_cortes_hechos_a_mano() => Assert.Equal(20, CashCases.Count);

    [Theory]
    [MemberData(nameof(CashCases))]
    public void La_formula_de_caja_coincide_con_la_cuenta_a_mano(string name)
    {
        var data = Find("cash.json", name);
        var now = DateTimeOffset.UtcNow;
        var payments = data["payments"]!.AsArray().Select(payment => new Payment
        {
            Kind = Read<PaymentKind>(payment!, "kind"),
            Method = Read<PaymentMethod>(payment!, "method"),
            Amount = Read<decimal>(payment!, "amount"),
            VerifiedAt = payment!["verified"]?.GetValue<bool>() == false ? null : now,
            VoidedAt = payment["voided"]?.GetValue<bool>() == true ? now : null,
        });
        var movements = data["movements"]!.AsArray().Select(movement => new CashMovement
        {
            Kind = Read<CashMovementKind>(movement!, "kind"),
            Amount = Read<decimal>(movement!, "amount"),
            Reason = "Otro",
        });

        Assert.Equal(Read<DayTotals>(data, "expected"), CashRules.Expected(Read<decimal>(data, "openingCash"), payments, movements));
    }

    [Theory]
    [MemberData(nameof(PriceCases))]
    public void El_precio_suma_sus_opciones(string name)
    {
        var data = Find("prices.json", name);
        Assert.Equal(
            Read<decimal>(data, "expected"),
            MenuRules.UnitPrice(Read<decimal>(data, "basePrice"), Read<decimal[]>(data, "optionDeltas")));
    }

    [Theory]
    [MemberData(nameof(WorkedTimeCases))]
    public void Las_horas_trabajadas_coinciden_con_la_cuenta_a_mano(string name)
    {
        var data = Find("worked-time.json", name);
        Assert.Equal(
            Read<int>(data, "minutes"),
            AttendanceRules.WorkedMinutes(Read<DateTimeOffset>(data, "from"), Read<DateTimeOffset>(data, "to")));
    }

    [Fact]
    public void Lo_que_se_quita_dice_sin()
    {
        var cases = RuleFiles.Read("options.json").AsArray();
        Assert.Equal(5, cases.Count);
        Assert.All(cases, option => Assert.Equal(
            Read<string>(option!, "expected"),
            MenuRules.OptionLabel(Read<string>(option!, "name"), Read<OptionGroupKind>(option!, "kind"))));
    }

    [Fact]
    public void Los_motivos_de_rechazo_son_los_mismos_en_la_tableta()
    {
        var file = RuleFiles.Read("rejections.json");
        var shared = new[] { "device", "server" }
            .SelectMany(group => file[group]!.AsObject())
            .Select(entry => new Rejection(entry.Key, entry.Value!.GetValue<string>()));
        var defined = typeof(Rejections).GetFields(BindingFlags.Public | BindingFlags.Static)
            .Select(field => (Rejection)field.GetValue(null)!);

        Assert.Equal(defined.OrderBy(rejection => rejection.Code), shared.OrderBy(rejection => rejection.Code));
    }

    [Fact]
    public void Los_20_comandos_piden_lo_mismo_en_la_tableta()
    {
        var shared = RuleFiles.Read("commands.json").AsArray().Select(command => Describe(
            Read<string>(command!, "type"), Read<Permission?>(command!, "permission"), Read<DeviceRole[]>(command!, "devices")));
        var defined = CommandCatalog.All.Values.Select(command => Describe(command.Type, command.Permission, command.Devices));

        Assert.Equal(20, CommandCatalog.All.Count);
        Assert.Equal(defined, shared);
    }

    private static string Describe(string type, Permission? permission, IEnumerable<DeviceRole> devices) =>
        $"{type} {permission} {string.Join(',', devices)}";

    private static TheoryData<string> Names(string file) =>
        [.. RuleFiles.Read(file).AsArray().Select(data => data!["name"]!.GetValue<string>())];

    private static JsonNode Find(string file, string name) =>
        RuleFiles.Read(file).AsArray().Single(data => data!["name"]!.GetValue<string>() == name)!;

    private static T Read<T>(JsonNode node, string property) => node[property].Deserialize<T>(ApiHost.Json)!;
}
