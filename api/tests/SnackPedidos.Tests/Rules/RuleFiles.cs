using System.Text.Json.Nodes;

namespace SnackPedidos.Tests.Rules;

/// <summary>Casos de la carpeta "rules", los mismos que corre la tableta.</summary>
public static class RuleFiles
{
    private static readonly string Folder = FindFolder();

    public static JsonNode Read(string name) => JsonNode.Parse(File.ReadAllText(Path.Combine(Folder, name)))!;

    public static IEnumerable<(string File, JsonObject Scenario)> Scenarios() =>
        Directory.GetFiles(Path.Combine(Folder, "scenarios"), "*.json").Order(StringComparer.Ordinal)
            .SelectMany(path => JsonNode.Parse(File.ReadAllText(path))!.AsArray()
                .Select(scenario => (Path.GetFileNameWithoutExtension(path), scenario!.AsObject())));

    private static string FindFolder()
    {
        for (var folder = new DirectoryInfo(AppContext.BaseDirectory); folder is not null; folder = folder.Parent)
        {
            var candidate = Path.Combine(folder.FullName, "rules");
            if (File.Exists(Path.Combine(candidate, "shop.json")))
            {
                return candidate;
            }
        }

        throw new DirectoryNotFoundException("No se encontró la carpeta rules.");
    }
}
