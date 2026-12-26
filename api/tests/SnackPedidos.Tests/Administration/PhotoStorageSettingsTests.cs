using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Tests.Administration;

public sealed class PhotoStorageSettingsTests
{
    private const string Complete = """
        # Cloudflare
        R2__Endpoint = https://cuenta.r2.cloudflarestorage.com
        R2__AccessKeyId=llave
        R2__SecretAccessKey=secreto==
        R2__UploadsBucket=antojo-subidas
        R2__PhotosBucket=antojo-fotos
        R2__PublicBaseUrl=https://img.ejemplo.com
        """;

    [Fact]
    public void Lee_las_llaves_de_un_archivo()
    {
        var problems = new List<string>();

        var settings = PhotoStorageSettings.Read(PhotoStorageSettings.ParseFile(Complete), problems);

        Assert.Empty(problems);
        Assert.Equal(
            new PhotoStorageSettings(
                "https://cuenta.r2.cloudflarestorage.com", "llave", "secreto==", "antojo-subidas", "antojo-fotos", "https://img.ejemplo.com"),
            settings);
        Assert.False(settings!.IsLocal);
        Assert.Equal(PhotoStorageSettings.Names.Order(), settings.ToValues().Keys.Order());
    }

    [Theory]
    [InlineData("R2__AccessKeyId=llave", "", "Falta R2__AccessKeyId")]
    [InlineData("https://img.ejemplo.com", "http://img.ejemplo.com", "R2__PublicBaseUrl no es válida")]
    [InlineData("https://img.ejemplo.com", "https://img.ejemplo.com/", "R2__PublicBaseUrl no es válida")]
    [InlineData("antojo-fotos", "antojo-subidas", "deben ser distintos")]
    public void Dice_que_hay_que_corregir_sin_mostrar_el_secreto(string from, string to, string expected)
    {
        var problems = new List<string>();

        Assert.Null(PhotoStorageSettings.Read(
            PhotoStorageSettings.ParseFile(Complete.Replace(from, to, StringComparison.Ordinal)), problems));

        Assert.Contains(expected, Assert.Single(problems), StringComparison.Ordinal);
        Assert.DoesNotContain("secreto", problems[0], StringComparison.Ordinal);
    }
}
