using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Tests.Supplies;

public sealed class StockRuleTests
{
    private static readonly Guid Product = Guid.CreateVersion7();
    private static readonly Guid Large = Guid.CreateVersion7();
    private static readonly Guid Cream = Guid.CreateVersion7();
    private static readonly (Guid Cups, Guid Corn, Guid Cream) Supply = (Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7());
    private static readonly DateTimeOffset Noon = new(2026, 12, 20, 18, 0, 0, TimeSpan.Zero);

    private static readonly RecipeBook Recipes = new(
    [
        new RecipeLine { ProductId = Product, SupplyId = Supply.Cups, Quantity = 1 },
        new RecipeLine { ProductId = Product, SupplyId = Supply.Corn, Quantity = 150 },
        new RecipeLine { ProductId = Product, SupplyId = Supply.Cream, Quantity = 30 },
        new RecipeLine { OptionItemId = Large, SupplyId = Supply.Corn, Quantity = 80 },
        new RecipeLine { OptionItemId = Cream, SupplyId = Supply.Cream, Quantity = 40 },
    ]);

    [Fact]
    public void El_tamano_suma_y_quitar_resta_sin_bajar_de_cero()
    {
        Assert.Equal((1m, 150m, 30m), Usage());
        Assert.Equal((1m, 230m, 30m), Usage(new ChosenOption(Large, OptionGroupKind.Choice)));
        Assert.Equal((1m, 150m, 70m), Usage(new ChosenOption(Cream, OptionGroupKind.Extra)));
        Assert.Equal((1m, 230m, 0m), Usage(new ChosenOption(Large, OptionGroupKind.Choice), new ChosenOption(Cream, OptionGroupKind.Remove)));

        Assert.Empty(Recipes.UsageOf(Guid.CreateVersion7(), []));

        static (decimal, decimal, decimal) Usage(params ChosenOption[] options)
        {
            var usage = Recipes.UsageOf(Product, options);
            return (usage.GetValueOrDefault(Supply.Cups), usage.GetValueOrDefault(Supply.Corn), usage.GetValueOrDefault(Supply.Cream));
        }
    }

    [Theory]
    [InlineData(OrderStatus.Open, false, false, ItemStock.Untouched)]
    [InlineData(OrderStatus.Open, false, true, ItemStock.Untouched)]
    [InlineData(OrderStatus.Cancelled, false, false, ItemStock.Untouched)]
    [InlineData(OrderStatus.Open, true, false, ItemStock.Used)]
    [InlineData(OrderStatus.Delivered, true, false, ItemStock.Used)]
    [InlineData(OrderStatus.Ready, true, true, ItemStock.Wasted)]
    [InlineData(OrderStatus.Cancelled, true, false, ItemStock.Wasted)]
    public void Solo_lo_preparado_gasta_y_si_se_quita_es_merma(OrderStatus status, bool done, bool cancelled, ItemStock expected) =>
        Assert.Equal(expected, StockRules.StockOf(status, done ? Noon : null, cancelled ? Noon : null));

    [Theory]
    [InlineData(9, null)]
    [InlineData(8, StockAlertLevel.Low)]
    [InlineData(0.5, StockAlertLevel.Low)]
    [InlineData(0, StockAlertLevel.Out)]
    [InlineData(-3, StockAlertLevel.Out)]
    public void Avisa_al_llegar_al_minimo_y_al_llegar_a_cero(double available, StockAlertLevel? expected) =>
        Assert.Equal(expected, StockRules.LevelOf((decimal)available, minimum: 8));

    [Theory]
    [InlineData(StockAlertLevel.Low, StockAlertLevel.Low, -1, false, false)]
    [InlineData(StockAlertLevel.Low, StockAlertLevel.Out, -1, false, true)]
    [InlineData(StockAlertLevel.Low, StockAlertLevel.Out, -1, true, true)]
    [InlineData(StockAlertLevel.Out, StockAlertLevel.Out, -1, false, false)]
    [InlineData(StockAlertLevel.Out, StockAlertLevel.Low, -1, false, false)]
    [InlineData(StockAlertLevel.Low, StockAlertLevel.Low, 1, false, true)]
    [InlineData(StockAlertLevel.Low, StockAlertLevel.Low, 1, true, false)]
    [InlineData(StockAlertLevel.Low, StockAlertLevel.Low, null, false, false)]
    public void Lo_contestado_no_molesta_hasta_el_siguiente_dia(
        StockAlertLevel answered, StockAlertLevel level, int? dayOpenedHoursLater, bool onList, bool expected)
    {
        var alert = new StockAlert { Level = answered, State = StockAlertState.Snoozed, ResolvedAt = Noon };
        DateTimeOffset? opened = dayOpenedHoursLater is { } hours ? Noon.AddHours(hours) : null;
        Assert.Equal(expected, StockRules.AsksAgain(alert, level, opened, onList));
    }

    [Fact]
    public void Alcanza_para_lo_que_permita_el_insumo_que_se_acaba_primero()
    {
        var stock = new Dictionary<Guid, decimal> { [Supply.Cups] = 20, [Supply.Corn] = 1_900, [Supply.Cream] = -30 };
        var usage = new Dictionary<Guid, decimal> { [Supply.Cups] = 1, [Supply.Corn] = 150 };

        Assert.Equal(new Servings(12, Supply.Corn), StockRules.ServingsOf(usage, supply => stock[supply]));
        usage.Add(Supply.Cream, 30);
        Assert.Equal(new Servings(0, Supply.Cream), StockRules.ServingsOf(usage, supply => stock[supply]));
        Assert.Null(StockRules.ServingsOf(new Dictionary<Guid, decimal>(), supply => stock[supply]));
    }

    [Theory]
    [InlineData(SupplyUnit.Gram, 5000, 10000, 180, 90)]
    [InlineData(SupplyUnit.Gram, null, 2500, 100, 40)]
    [InlineData(SupplyUnit.Milliliter, null, 500, 20, 40)]
    [InlineData(SupplyUnit.Piece, null, 12, 30, 2.5)]
    [InlineData(SupplyUnit.Piece, 50, 150, 100, 33.33)]
    public void El_ultimo_precio_es_de_lo_que_se_compra(SupplyUnit unit, int? pack, double bought, double paid, double expected) =>
        Assert.Equal(new decimal(expected), StockRules.PriceFor(StockRules.PricedQuantity(unit, pack), (decimal)paid, (decimal)bought), precision: 2);

    [Theory]
    [InlineData("Vasos", null, null, 8, null)]
    [InlineData("Vasos", "caja", 50, 8, null)]
    [InlineData("V", null, null, 8, "El nombre lleva de 2 a 40 letras.")]
    [InlineData("Vasos", "caja", null, 8, "Escribe cómo se compra y cuánto trae.")]
    [InlineData("Vasos", null, 50, 8, "Escribe cómo se compra y cuánto trae.")]
    [InlineData("Vasos", "caja", 0, 8, "Escribe cuánto trae.")]
    [InlineData("Vasos", null, null, -1, "Revisa la cantidad.")]
    [InlineData("Vasos", null, null, 1_000_001, "Revisa la cantidad.")]
    public void Un_insumo_se_revisa_antes_de_guardarse(string name, string? pack, int? packQuantity, int minimum, string? expected) =>
        Assert.Equal(expected, SupplyRules.FindProblem(name, pack, packQuantity, minimum));

    [Theory]
    [InlineData(null, null)]
    [InlineData("899 123 4567", null)]
    [InlineData("+52 (899) 123-4567", null)]
    [InlineData("123", "Revisa el teléfono.")]
    [InlineData("javascript:1234567", "Revisa el teléfono.")]
    public void El_telefono_del_proveedor_solo_lleva_numeros(string? phone, string? expected) =>
        Assert.Equal(expected, SupplyRules.FindSupplierProblem("Don Beto", null, phone, [1, 4]));
}
