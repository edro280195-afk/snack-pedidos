using System.Buffers.Binary;
using System.Security.Cryptography;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Infrastructure.Access;

namespace SnackPedidos.Tests.Access;

public sealed class CredentialTests
{
    private static readonly AccessKeys Keys = new(RandomNumberGenerator.GetBytes(32), RandomNumberGenerator.GetBytes(32), RandomNumberGenerator.GetBytes(32));
    private readonly CredentialService _credentials = new(Keys);

    [Fact]
    public void La_credencial_dice_su_negocio_y_no_contiene_la_huella()
    {
        var business = Guid.CreateVersion7();

        var issued = _credentials.Issue(CredentialKind.Session, business);
        var read = _credentials.Read(CredentialKind.Session, issued.Token);

        Assert.Equal(new PresentedCredential(business, issued.Hash), read);
        Assert.DoesNotContain(issued.Hash, issued.Token, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Cambiar_cualquier_caracter_la_invalida()
    {
        var token = _credentials.Issue(CredentialKind.Session, Guid.CreateVersion7()).Token;

        // El último carácter de cada parte puede llevar bits sin uso, así que se cambian los demás.
        foreach (var index in Enumerable.Range(0, token.Length).Where(position => position != token.Length - 1 && token[position] != '.' && token[position + 1] != '.'))
        {
            var changed = token[..index] + (token[index] == 'A' ? 'B' : 'A') + token[(index + 1)..];
            Assert.Null(_credentials.Read(CredentialKind.Session, changed));
        }
    }

    [Fact]
    public void Una_credencial_no_sirve_para_otra_cosa()
    {
        var device = _credentials.Issue(CredentialKind.Device, Guid.CreateVersion7()).Token;
        var choice = _credentials.IssueBusinessChoice(Guid.CreateVersion7(), false, DateTimeOffset.UtcNow.AddMinutes(5));

        Assert.Null(_credentials.Read(CredentialKind.Session, device));
        Assert.Null(_credentials.Read(CredentialKind.Session, choice));
        Assert.Null(_credentials.ReadBusinessChoice(device, DateTimeOffset.UtcNow));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(".")]
    [InlineData("a.b.c")]
    [InlineData("%%%.%%%")]
    [InlineData("AAAA.AAAA")]
    public void La_basura_se_rechaza_sin_fallar(string? token)
    {
        Assert.Null(_credentials.Read(CredentialKind.Session, token));
        Assert.Null(_credentials.ReadBusinessChoice(token, DateTimeOffset.UtcNow));
        Assert.Null(_credentials.FingerprintOf(token));
    }

    [Fact]
    public void Un_secreto_de_un_negocio_no_se_abre_a_nombre_de_otro()
    {
        var box = new SecretBox(Keys);
        var business = Guid.CreateVersion7();

        var sealedText = box.Seal(business, "llave privada");

        Assert.Equal("llave privada", box.Open(business, sealedText));
        Assert.ThrowsAny<CryptographicException>(() => box.Open(Guid.CreateVersion7(), sealedText));
    }

    [Fact]
    public async Task La_api_guarda_contrasenas_y_pin_con_las_vueltas_recomendadas()
    {
        await using var api = Support.ApiHost.Create("Host=127.0.0.1;Port=1;Database=x;Username=app_runtime;Password=x");
        var hasher = api.Services.GetRequiredService<SecretHasher>();
        var person = Guid.CreateVersion7();

        // Formato 3 de ASP.NET Core: versión, algoritmo (2 = SHA-512) y vueltas, en ese orden.
        foreach (var hash in new[] { hasher.HashPassword("mango con chile"), hasher.HashPin(person, "4826") })
        {
            var bytes = Convert.FromBase64String(hash);
            Assert.Equal(1, bytes[0]);
            Assert.Equal(2u, BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(1)));
            Assert.Equal(210_000u, BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(5)));
        }
    }

    [Fact]
    public void El_mismo_pin_de_dos_personas_no_se_parece_ni_se_intercambia()
    {
        var hasher = new SecretHasher(Keys, 1_000);
        var (ana, beto) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        var hash = hasher.HashPin(ana, "4826");

        Assert.True(hasher.VerifyPin(hash, ana, "4826"));
        Assert.False(hasher.VerifyPin(hash, beto, "4826"));
        Assert.False(new SecretHasher(Keys with { Pepper = RandomNumberGenerator.GetBytes(32) }, 1_000).VerifyPin(hash, ana, "4826"));
    }

    [Fact]
    public void Las_llaves_de_avisos_tienen_la_forma_que_piden_los_navegadores()
    {
        var keys = VapidKeys.Create();
        var publicKey = System.Buffers.Text.Base64Url.DecodeFromChars(keys.PublicKey);

        Assert.Equal(65, publicKey.Length);
        Assert.Equal(0x04, publicKey[0]);
        Assert.Equal(32, System.Buffers.Text.Base64Url.DecodeFromChars(keys.PrivateKey).Length);
        Assert.NotEqual(keys, VapidKeys.Create());
    }
}
