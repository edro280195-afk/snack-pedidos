namespace SnackPedidos.Domain.Platform;

/// <summary>Letras de los mostradores: A, B, C… y luego AA, AB… Sin I ni O, que se confunden con 1 y 0.</summary>
public static class CounterLetters
{
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ";

    public const int MaxLength = 3;

    /// <summary>No se acaban: un negocio puede tener los mostradores que quiera.</summary>
    public static IEnumerable<string> All
    {
        get
        {
            IEnumerable<string> previous = [string.Empty];
            while (true)
            {
                var current = previous.SelectMany(start => Alphabet.Select(letter => start + letter)).ToList();
                foreach (var letters in current)
                {
                    yield return letters;
                }

                previous = current;
            }
        }
    }

    public static bool IsValid(string? letters) =>
        letters is { Length: > 0 and <= MaxLength } && letters.All(letter => Alphabet.Contains(letter));
}
