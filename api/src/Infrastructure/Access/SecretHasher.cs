using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace SnackPedidos.Infrastructure.Access;

/// <summary>Contraseñas y PIN con PBKDF2, sal propia y 210 000 vueltas, como recomienda OWASP.</summary>
public sealed class SecretHasher
{
    public const int RecommendedIterations = 210_000;
    private static readonly object NoUser = new();
    private readonly PasswordHasher<object> _hasher;
    private readonly byte[] _pepper;
    private readonly string _nobody;

    public SecretHasher(AccessKeys keys, int iterations = RecommendedIterations)
    {
        _hasher = new PasswordHasher<object>(Options.Create(new PasswordHasherOptions { IterationCount = iterations }));
        _pepper = keys.Pepper;
        _nobody = _hasher.HashPassword(NoUser, Convert.ToHexString(RandomNumberGenerator.GetBytes(16)));
    }

    public string HashPassword(string password) => _hasher.HashPassword(NoUser, password);

    public bool VerifyPassword(string hash, string password) =>
        _hasher.VerifyHashedPassword(NoUser, hash, password) != PasswordVerificationResult.Failed;

    /// <summary>Tarda lo mismo que una revisión real, para que el tiempo no revele si el usuario existe.</summary>
    public void VerifyNobody(string password) => _hasher.VerifyHashedPassword(NoUser, _nobody, password);

    public string HashPin(Guid staffMemberId, string pin) => _hasher.HashPassword(NoUser, Season(staffMemberId, pin));

    public bool VerifyPin(string hash, Guid staffMemberId, string pin) =>
        _hasher.VerifyHashedPassword(NoUser, hash, Season(staffMemberId, pin)) != PasswordVerificationResult.Failed;

    /// <summary>Solo hay 10 000 PIN posibles: sin la pimienta, una copia de la base bastaría para probarlos todos.</summary>
    private string Season(Guid staffMemberId, string pin) =>
        Convert.ToHexString(HMACSHA256.HashData(_pepper, Encoding.UTF8.GetBytes($"pin:{staffMemberId}:{pin}")));
}
