using System.Buffers.Text;
using System.Security.Cryptography;

namespace SnackPedidos.Infrastructure.Access;

/// <summary>Llaves con las que un negocio firma sus avisos. Cada negocio tiene las suyas.</summary>
public sealed record VapidKeys(string PublicKey, string PrivateKey)
{
    public static VapidKeys Create()
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var parameters = key.ExportParameters(includePrivateParameters: true);
        byte[] point = [0x04, .. parameters.Q.X!, .. parameters.Q.Y!];
        return new VapidKeys(Base64Url.EncodeToString(point), Base64Url.EncodeToString(parameters.D!));
    }
}
