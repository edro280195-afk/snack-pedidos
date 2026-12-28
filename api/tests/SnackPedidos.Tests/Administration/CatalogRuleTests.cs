using SnackPedidos.Domain.Catalog;
using SnackPedidos.Tests.Rules;

namespace SnackPedidos.Tests.Administration;

public sealed class CatalogRuleTests
{
    private static readonly OptionDraft Small = new("Chico", 0, true);
    private static readonly OptionDraft Large = new("Grande", 25, false);

    [Fact]
    public void Elegir_uno_lleva_exactamente_uno_marcado()
    {
        Assert.Null(CatalogRules.FindProblem(OptionGroupKind.Choice, 1, [Small, Large]));
        Assert.NotNull(CatalogRules.FindProblem(OptionGroupKind.Choice, 1, [Large]));
        Assert.NotNull(CatalogRules.FindProblem(OptionGroupKind.Choice, 1, [Small, Large with { IsDefault = true }]));
        Assert.Equal((1, 1), CatalogRules.Limits(OptionGroupKind.Choice, 5, 2));
    }

    [Theory]
    [InlineData(0, false)]
    [InlineData(1, true)]
    [InlineData(2, true)]
    [InlineData(3, false)]
    public void Los_extras_dejan_elegir_de_uno_a_todos(int max, bool valid)
    {
        var problem = CatalogRules.FindProblem(OptionGroupKind.Extra, max, [new("Elote", 10, false), new("Queso", 15, false)]);

        Assert.Equal(valid, problem is null);
    }

    [Fact]
    public void Quitar_algo_no_cambia_el_precio()
    {
        Assert.Null(CatalogRules.FindProblem(OptionGroupKind.Remove, 1, [new("Chile", 0, false)]));
        Assert.NotNull(CatalogRules.FindProblem(OptionGroupKind.Remove, 1, [new("Chile", 5, false)]));
        Assert.Equal((0, 4), CatalogRules.Limits(OptionGroupKind.Remove, 1, 4));
    }

    [Fact]
    public void Las_opciones_llevan_nombre_y_no_se_repiten()
    {
        Assert.Null(CatalogRules.FindProblem(OptionGroupKind.Extra, 1, [new("G", 0, false)]));
        Assert.NotNull(CatalogRules.FindProblem(OptionGroupKind.Extra, 1, [new(" ", 0, false)]));
        Assert.NotNull(CatalogRules.FindProblem(OptionGroupKind.Extra, 1, [new("Queso", 0, false), new("queso ", 5, false)]));
        Assert.NotNull(CatalogRules.FindProblem(OptionGroupKind.Extra, 1, []));
        Assert.NotNull(CatalogRules.FindProblem(OptionGroupKind.Extra, 1, [new(new string('a', 41), 0, false)]));
    }

    [Fact]
    public void Cada_dibujo_existe_y_es_el_mismo_que_conoce_la_app()
    {
        // Cada dibujo viene en dos tamaños: el de los botones y el de las tarjetas.
        var folder = Path.Combine(RuleFiles.Folder, "..", "web", "projects", "shared", "public", "arte");
        var files = Directory.GetFiles(folder).Select(file => Path.GetFileName(file));

        Assert.Equal(CategoryArt.Keys.SelectMany(key => new[] { $"{key}-160.webp", $"{key}-480.webp" }).Order(), files.Order());
        Assert.Equal(CategoryArt.Keys.Order(), RuleFiles.Read("drawings.json").AsArray().Select(key => (string)key!).Order());
    }

    [Theory]
    [InlineData("0", true)]
    [InlineData("55.50", true)]
    [InlineData("10000", true)]
    [InlineData("10000.01", false)]
    [InlineData("-1", false)]
    [InlineData("9.999", false)]
    public void El_precio_es_una_cantidad_de_dinero(string price, bool valid) =>
        Assert.Equal(valid, CatalogRules.FindPriceProblem(decimal.Parse(price, System.Globalization.CultureInfo.InvariantCulture)) is null);
}
