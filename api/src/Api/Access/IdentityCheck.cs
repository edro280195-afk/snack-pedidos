using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Access;

/// <summary>Comprueba que alguien es quien dice, con su PIN o con su contraseña. No abre ninguna sesión.</summary>
public sealed class IdentityCheck(AppDbContext db, CurrentAccess access, PinService pins, PasswordService passwords)
{
    /// <returns>Qué salió mal, o nulo si sí es esa persona.</returns>
    public async Task<IResult?> FindProblemAsync(Guid staffMemberId, string? pin, string? password, CancellationToken cancellationToken)
    {
        if (pin is not null)
        {
            return access.Device is { } device && access.Business!.PinEnabled
                ? FindPinProblem(await pins.CheckAsync(device.Id, staffMemberId, pin, cancellationToken))
                : Problems.Forbidden("pin_disabled", "Aquí no se usa PIN. Pon tu contraseña");
        }

        var username = await db.InTransactionAsync(
            token => (from staff in db.Set<StaffMember>()
                      where staff.Id == staffMemberId && staff.Active
                      join user in db.Set<AppUser>() on staff.UserId equals user.Id
                      select user.Username).SingleOrDefaultAsync(token),
            cancellationToken);
        return username is not null && password is not null
            && await passwords.SignInAsync(username, password, cancellationToken) is not null
                ? null
                : Problems.Unauthorized("wrong_password", "Contraseña incorrecta. Tras 5 intentos hay que esperar 15 minutos.");
    }

    public static IResult? FindPinProblem(PinResult result) => result switch
    {
        PinResult.Correct => null,
        PinResult.Locked => Problems.TooManyAttempts("Demasiados intentos. Espera 15 minutos o entra con tu usuario"),
        _ => Problems.Unauthorized("wrong_pin", "PIN incorrecto"),
    };
}
