using System.Text.Json;
using System.Text.Json.Nodes;
using SnackPedidos.Api.Commands;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Rules;

public sealed class OrderScenarioTests(ApiHost api) : ScenarioTests(api), IClassFixture<ApiHost>
{
    public static TheoryData<string> Names => NamesIn("orders");

    [Theory]
    [MemberData(nameof(Names))]
    public Task Pedidos(string name) => CheckAsync("orders", name);
}

public sealed class ItemScenarioTests(ApiHost api) : ScenarioTests(api), IClassFixture<ApiHost>
{
    public static TheoryData<string> Names => NamesIn("items");

    public static TheoryData<string> Requests => NamesIn("requests");
    public static TheoryData<string> Pickups => NamesIn("pickups");

    [Theory]
    [MemberData(nameof(Names))]
    public Task Productos(string name) => CheckAsync("items", name);

    [Theory]
    [MemberData(nameof(Requests))]
    public Task Solicitudes(string name) => CheckAsync("requests", name);

    [Theory]
    [MemberData(nameof(Pickups))]
    public Task Pedidos_de_la_app(string name) => CheckAsync("pickups", name);
}

public sealed class PaymentScenarioTests(ApiHost api) : ScenarioTests(api), IClassFixture<ApiHost>
{
    public static TheoryData<string> Names => NamesIn("payments");

    public static TheoryData<string> Access => NamesIn("access");

    [Theory]
    [MemberData(nameof(Names))]
    public Task Pagos(string name) => CheckAsync("payments", name);

    [Theory]
    [MemberData(nameof(Access))]
    public Task Permisos(string name) => CheckAsync("access", name);
}

public sealed class DayScenarioTests(ApiHost api) : ScenarioTests(api), IClassFixture<ApiHost>
{
    public static TheoryData<string> Names => NamesIn("day");

    public static TheoryData<string> Complete => NamesIn("complete");

    [Theory]
    [MemberData(nameof(Names))]
    public Task Dia(string name) => CheckAsync("day", name);

    [Theory]
    [MemberData(nameof(Complete))]
    public Task Completo(string name) => CheckAsync("complete", name);

    [Fact]
    public void Ningun_archivo_de_casos_se_queda_sin_correr() =>
        Assert.Equal(
            ["access", "complete", "day", "items", "orders", "payments", "pickups", "requests"],
            RuleFiles.Scenarios().Select(entry => entry.File).Distinct());

    [Fact]
    public Task La_tienda_de_ejemplo_llega_a_la_tableta_tal_como_esta_escrita() => CheckShopAsync();
}

/// <summary>
/// Los casos de rules/scenarios contra PostgreSQL real. La tableta corre exactamente los mismos. Se reparten en clases
/// para que corran a la vez.
/// </summary>
public abstract class ScenarioTests(ApiHost api)
{
    private static readonly Dictionary<string, string> Reasons = new[] { "device", "server" }
        .SelectMany(group => RuleFiles.Read("rejections.json")[group]!.AsObject())
        .ToDictionary(entry => entry.Key, entry => entry.Value!.GetValue<string>());

    protected static TheoryData<string> NamesIn(string file) =>
        [.. RuleFiles.Scenarios().Where(entry => entry.File == file).Select(entry => Name(entry.Scenario))];

    protected async Task CheckAsync(string file, string name)
    {
        var scenario = RuleFiles.Scenarios().Single(entry => entry.File == file && Name(entry.Scenario) == name).Scenario;
        var shop = await ScenarioShop.CreateAsync(api, scenario["business"]?.AsObject());
        var sent = await RunAsync(shop, scenario);

        var state = await shop.SnapshotAsync();
        var then = scenario["then"]!.AsObject();
        Compare(then, shop.Restore(state)!, scenario["exact"]?.GetValue<bool>() == true);
        CompareQueue(then, state, shop);

        // Todo el lote otra vez, como cuando se pierde la respuesta y la tableta reintenta.
        foreach (var (device, commands, first) in sent)
        {
            var again = await shop.SendAsync(device, commands);
            Assert.Equal(
                first.Results.Select(result => result with { Status = CommandStatus.Duplicate, OriginalStatus = result.Status }),
                again.Results);
        }

        var after = await shop.SnapshotAsync();
        state.Remove("serverTime");
        after.Remove("serverTime");
        Assert.Equal(state.ToJsonString(), after.ToJsonString());
    }

    protected async Task CheckShopAsync()
    {
        var shop = await ScenarioShop.CreateAsync(api);
        var state = shop.Restore(await shop.SnapshotAsync())!.AsObject();
        var expected = RuleFiles.Read("shop.json")["state"]!.AsObject();

        Assert.Equal(expected.Select(entry => entry.Key).Prepend("serverTime"), state.Select(entry => entry.Key));
        expected.Remove("revision");
        expected["business"]!["slug"] = state["business"]!["slug"]!.GetValue<string>();
        expected["business"]!["photosUrl"] = $"{ApiHost.PhotosUrl}/b/{shop.BusinessId}";
        Compare(expected, state, exact: true);
    }

    /// <summary>Junta en un solo lote lo que sale seguido del mismo equipo, como hace la cola de la tableta.</summary>
    private static async Task<List<(DeviceRole Device, List<CommandEnvelope> Commands, CommandBatchResult Result)>> RunAsync(
        ScenarioShop shop, JsonObject scenario)
    {
        var setups = RuleFiles.Read("shop.json")["setups"]!;
        var steps = scenario["setup"]!.AsArray()
            .SelectMany(setup => setups[setup!.GetValue<string>()]!.AsArray())
            .Concat(scenario["steps"]!.AsArray())
            .Select(step => step!)
            .ToList();

        var sent = new List<(DeviceRole, List<CommandEnvelope>, CommandBatchResult)>();
        var position = 0;
        while (position < steps.Count)
        {
            if (FromCustomer(steps[position]))
            {
                var asked = steps[position++];
                await (Type(asked) == "customer.request" ? shop.RequestAsync(asked) : shop.PickupAsync(asked));
                continue;
            }

            var device = Device(steps[position]);
            var batch = steps.Skip(position).TakeWhile(step => !FromCustomer(step) && Device(step) == device).ToList();
            var commands = batch.ConvertAll(shop.Command);
            var result = await shop.SendAsync(device, commands);
            foreach (var (step, answer) in batch.Zip(result.Results))
            {
                CheckAnswer(step, answer);
            }

            sent.Add((device, commands, result));
            position += batch.Count;
        }

        return sent;
    }

    private static bool FromCustomer(JsonNode step) => Type(step).StartsWith("customer.", StringComparison.Ordinal);

    private static void CheckAnswer(JsonNode step, CommandResult answer)
    {
        var expected = step["expect"]?.GetValue<string>() ?? "applied";
        var actual = answer.Status == CommandStatus.Applied ? "applied" : answer.Code;
        Assert.True(expected == actual, $"{Type(step)} de las {step["at"]}: se esperaba {expected} y resultó {actual}");
        Assert.Equal(answer.Code is null ? null : Reasons[answer.Code], answer.Reason);
    }

    private static void CompareQueue(JsonObject then, JsonObject state, ScenarioShop shop)
    {
        if (then["ahead"] is not { } ahead)
        {
            return;
        }

        var orders = state["orders"]!.AsArray().Select(order => new CustomerOrder
        {
            Id = order!["id"]!.GetValue<Guid>(),
            SalesDayId = order["salesDayId"]!.GetValue<Guid>(),
            Folio = order["folio"]!.GetValue<int>(),
            Status = order["status"].Deserialize<OrderStatus>(ApiHost.Json),
            CreatedAt = order["createdAt"]!.GetValue<DateTimeOffset>(),
            PublicToken = string.Empty,
        }).ToList();
        foreach (var (alias, expected) in ahead.AsObject())
        {
            Assert.Equal(expected!.GetValue<int>(), QueueRules.CountAhead(orders.Single(order => order.Id == shop.Id(alias)), orders));
        }
    }

    private static void Compare(JsonObject then, JsonNode actual, bool exact)
    {
        foreach (var (key, expected) in then)
        {
            if (key != "ahead")
            {
                Compare(expected, actual[key], key, exact);
            }
        }
    }

    private static void Compare(JsonNode? expected, JsonNode? actual, string path, bool exact)
    {
        switch (expected)
        {
            case JsonObject data:
                Assert.True(actual is JsonObject, $"{path}: se esperaba un objeto y llegó {actual?.ToJsonString() ?? "null"}");
                if (exact)
                {
                    // Cambian en cada corrida; de lo demás no puede faltar ni sobrar nada.
                    Assert.Equal(data.Select(entry => entry.Key), actual!.AsObject().Select(entry => entry.Key).Except(["revision", "publicToken"]));
                }

                foreach (var (key, value) in data)
                {
                    Assert.True(actual!.AsObject().ContainsKey(key), $"{path}.{key} no existe");
                    Compare(value, actual[key], $"{path}.{key}", exact);
                }

                break;
            case JsonArray list:
                Assert.True(actual is JsonArray, $"{path}: se esperaba una lista y llegó {actual?.ToJsonString() ?? "null"}");
                Assert.True(list.Count == actual!.AsArray().Count, $"{path}: se esperaban {list.Count} y llegaron {actual.AsArray().Count}");
                foreach (var (index, value) in list.Index())
                {
                    Compare(value, actual[index], $"{path}[{index}]", exact);
                }

                break;
            default:
                Assert.True(SameValue(expected, actual), $"{path}: se esperaba {expected?.ToJsonString() ?? "null"} y llegó {actual?.ToJsonString() ?? "null"}");
                break;
        }
    }

    /// <summary>40 y 40.00 son la misma cantidad.</summary>
    private static bool SameValue(JsonNode? expected, JsonNode? actual) =>
        expected?.GetValueKind() == JsonValueKind.Number && actual?.GetValueKind() == JsonValueKind.Number
            ? expected.Deserialize<decimal>() == actual.Deserialize<decimal>()
            : JsonNode.DeepEquals(expected, actual);

    private static string Name(JsonObject scenario) => scenario["name"]!.GetValue<string>();

    private static string Type(JsonNode step) => step["type"]!.GetValue<string>();

    private static DeviceRole Device(JsonNode step) =>
        (step["from"] ?? JsonValue.Create("counter")).Deserialize<DeviceRole>(ApiHost.Json);
}
