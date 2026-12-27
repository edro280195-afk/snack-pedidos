using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using SnackPedidos.Infrastructure.Push;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Customers;

public sealed class PushTests
{
    private const string BrowserKey = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    private const string Auth = "BTBZMqHH6r4Tts7J_aSIgg";

    /// <summary>El ejemplo oficial del RFC 8291: mismas llaves, mismo resultado, byte por byte.</summary>
    [Fact]
    public void Cifra_igual_que_el_ejemplo_del_estandar()
    {
        var point = Base64Url.DecodeFromChars("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
        using var sender = ECDiffieHellman.Create(new ECParameters
        {
            Curve = ECCurve.NamedCurves.nistP256,
            D = Base64Url.DecodeFromChars("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"),
            Q = new ECPoint { X = point[1..33], Y = point[33..] },
        });

        var body = PushEncryption.Encrypt(
            "When I grow up, I want to be a watermelon"u8, BrowserKey, Auth, sender, Base64Url.DecodeFromChars("DGv6ra1nlYgDCS1FRnbzlw"));

        Assert.Equal(
            "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_"
            + "yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
            Base64Url.EncodeToString(body));
    }

    [Fact]
    public void Solo_lo_abre_el_navegador_que_lo_pidio()
    {
        var (mine, other) = (new TestPush("https://web.push.apple.com/a"), new TestPush("https://web.push.apple.com/b"));
        var body = PushEncryption.Encrypt(Encoding.UTF8.GetBytes("¡Antojo listo!"), mine.Request.Keys.P256dh, mine.Request.Keys.Auth);

        Assert.Equal("¡Antojo listo!", mine.Open(body));
        Assert.ThrowsAny<CryptographicException>(() => other.Open(body));
    }

    [Theory]
    [InlineData(BrowserKey, Auth, true)]
    [InlineData(BrowserKey + "=", Auth + "==", true)]
    [InlineData(BrowserKey, "corta", false)]
    [InlineData("BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", Auth, false)]
    [InlineData("no es una llave", Auth, false)]
    [InlineData(null, null, false)]
    public void Revisa_las_llaves_antes_de_guardarlas(string? key, string? auth, bool valid) =>
        Assert.Equal(valid, PushEncryption.AreKeysValid(key, auth));

    [Theory]
    [InlineData("https://fcm.googleapis.com/fcm/send/abc", true)]
    [InlineData("https://web.push.apple.com/QOabc", true)]
    [InlineData("https://updates.push.services.mozilla.com/wpush/v2/abc", true)]
    [InlineData("https://wns2-bl2p.notify.windows.com/w/?token=abc", true)]
    [InlineData("http://fcm.googleapis.com/fcm/send/abc", false)]
    [InlineData("https://fcm.googleapis.com:8443/fcm/send/abc", false)]
    [InlineData("https://fcm.googleapis.com@127.0.0.1/abc", false)]
    [InlineData("https://127.0.0.1/abc", false)]
    [InlineData("https://169.254.169.254/latest/meta-data", false)]
    [InlineData("https://fcm.googleapis.com.ejemplo.test/abc", false)]
    [InlineData("https://ejemplopush.apple.com/abc", false)]
    [InlineData("/relativa", false)]
    [InlineData(null, false)]
    public void Solo_llama_a_quien_reparte_avisos(string? endpoint, bool known) =>
        Assert.Equal(known, PushServices.IsKnown(endpoint, out _));
}
