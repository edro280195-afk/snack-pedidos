using System.Globalization;
using Microsoft.Extensions.Configuration;
using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Infrastructure.Platform;

/// <summary>El precio y los días del plan. Si no se escriben, valen los de siempre.</summary>
public static class PlanSettings
{
    private const decimal MonthlyPrice = 299;
    private const int TrialDays = 15;
    private const int GraceDays = 5;

    /// <summary>Agrega a <paramref name="problems"/> lo que esté mal escrito: un precio equivocado no debe pasar en silencio.</summary>
    public static PlanTerms Read(IConfiguration configuration, ICollection<string> problems) => new(
        ReadNumber(configuration, "Plan:MonthlyPriceMxn", MonthlyPrice, 0, 100_000, problems),
        ReadDays(configuration, "Plan:TrialDays", TrialDays, 1, problems),
        ReadDays(configuration, "Plan:GraceDays", GraceDays, 0, problems));

    private static int ReadDays(IConfiguration configuration, string name, int usual, int min, ICollection<string> problems) =>
        (int)ReadNumber(configuration, name, usual, min, 365, problems, NumberStyles.None);

    private static decimal ReadNumber(
        IConfiguration configuration,
        string name,
        decimal usual,
        decimal min,
        decimal max,
        ICollection<string> problems,
        NumberStyles style = NumberStyles.AllowDecimalPoint)
    {
        if (configuration[name] is not { } text || string.IsNullOrWhiteSpace(text))
        {
            return usual;
        }

        if (decimal.TryParse(text, style, CultureInfo.InvariantCulture, out var value) && value >= min && value <= max)
        {
            return value;
        }

        problems.Add(FormattableString.Invariant(
            $"{name.Replace(":", "__", StringComparison.Ordinal)} no es válido: lleva un número de {min} a {max}."));
        return usual;
    }
}
