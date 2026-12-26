namespace SnackPedidos.Admin;

/// <summary>Lee opciones con la forma --nombre valor.</summary>
internal sealed class CommandOptions
{
    private readonly Dictionary<string, string> _values = [];

    public static CommandOptions Read(ReadOnlySpan<string> arguments, params string[] allowed)
    {
        var options = new CommandOptions();
        for (var index = 0; index < arguments.Length; index += 2)
        {
            var name = arguments[index];
            if (!allowed.Contains(name))
            {
                throw new InvalidOperationException($"no conozco la opción {name}. Se puede usar: {string.Join(", ", allowed)}");
            }

            if (index + 1 == arguments.Length)
            {
                throw new InvalidOperationException($"falta el valor de {name}.");
            }

            options._values[name] = arguments[index + 1];
        }

        return options;
    }

    public string Required(string name) => Optional(name) ?? throw new InvalidOperationException($"falta {name}.");

    public string? Optional(string name) => _values.GetValueOrDefault(name) is { Length: > 0 } value ? value : null;
}
