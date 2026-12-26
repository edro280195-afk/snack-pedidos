using System.Text.Json;
using Microsoft.Extensions.Configuration.UserSecrets;

namespace SnackPedidos.Admin;

/// <summary>Secretos de usuario de .NET: viven en el perfil de Windows, fuera del repositorio.</summary>
internal sealed class LocalSecrets
{
    private static readonly JsonSerializerOptions Format = new() { WriteIndented = true };
    private readonly string _path;
    private readonly SortedDictionary<string, string> _values;

    private LocalSecrets(string path, SortedDictionary<string, string> values)
    {
        _path = path;
        _values = values;
    }

    public string? this[string key]
    {
        get => _values.GetValueOrDefault(key);
        set => _values[key] = value ?? string.Empty;
    }

    public static LocalSecrets Load()
    {
        var id = typeof(LocalSecrets).Assembly
            .GetCustomAttributes(typeof(UserSecretsIdAttribute), false)
            .Cast<UserSecretsIdAttribute>()
            .Single()
            .UserSecretsId;
        var path = PathHelper.GetSecretsPathFromSecretsId(id);
        var values = File.Exists(path)
            ? JsonSerializer.Deserialize<SortedDictionary<string, string>>(File.ReadAllText(path)) ?? []
            : [];
        return new LocalSecrets(path, values);
    }

    public void Save()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
        File.WriteAllText(_path, JsonSerializer.Serialize(_values, Format));
    }
}
