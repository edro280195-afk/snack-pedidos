namespace SnackPedidos.Domain.Access;

public static class PinRules
{
    public const int Length = 4;

    private static readonly HashSet<string> Obvious = ["1212", "1122", "1313", "2020", "2121", "2580", "1010", "6969", "0852"];

    public static string? FindProblem(string pin)
    {
        if (pin.Length != Length || !pin.All(char.IsAsciiDigit))
        {
            return "El PIN lleva 4 números.";
        }

        var steps = pin.Zip(pin.Skip(1), (current, next) => next - current).Distinct().ToArray();
        var isSequence = steps is [0] or [1] or [-1];
        return isSequence || Obvious.Contains(pin) ? "Es muy fácil de adivinar. Prueba con otro." : null;
    }
}
