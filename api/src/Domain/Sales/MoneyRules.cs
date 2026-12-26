namespace SnackPedidos.Domain.Sales;

public static class MoneyRules
{
    /// <summary>Tope de una sola cantidad. Detiene un error de captura antes de que llegue a la caja.</summary>
    public const decimal Max = 1_000_000m;

    /// <summary>Cero o más, sin fracciones de centavo.</summary>
    public static bool IsValid(decimal amount) => amount is >= 0 and <= Max && decimal.Round(amount, 2) == amount;

    public static bool IsPositive(decimal amount) => amount > 0 && IsValid(amount);
}
