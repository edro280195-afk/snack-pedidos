using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Api.Administration;

/// <param name="AllowCustomerAddons">El cliente puede pedir algo más desde su celular.</param>
/// <param name="ShowNamesOnTv">Sin esto la tele solo muestra números.</param>
/// <param name="LogoId">Una foto ya publicada, o vacío para no llevar logo.</param>
public sealed record BusinessSettings(
    string Name,
    bool PinEnabled,
    bool CashierCanRefund,
    bool CashierSeesDifference,
    bool AllowCustomerAddons,
    bool ShowNamesOnTv = true,
    Guid? LogoId = null);

/// <param name="PhotosUrl">Carpeta de sus fotos, para mostrar el logo.</param>
public sealed record SettingsView(BusinessSettings Settings, string PhotosUrl);

public static class SettingsEndpoints
{
    private const int MaxNameLength = 60;

    public static void MapSettings(this IEndpointRouteBuilder routes)
    {
        var settings = routes.MapGroup("/api/admin/settings").RequirePermission(Permission.ManageBusiness).AddEndpointFilter<AnnounceChange>();
        settings.MapGet("/", ReadAsync);
        settings.MapPut("/", SaveAsync);
    }

    private static async Task<SettingsView> ReadAsync(
        CurrentAccess access, AppDbContext db, PhotoStorage photos, CancellationToken cancellationToken) =>
        new(
            await db.InTransactionAsync(
                token => db.Set<Business>()
                    .Select(business => new BusinessSettings(
                        business.Name,
                        business.PinEnabled,
                        business.CashierCanRefund,
                        business.CashierSeesDifference,
                        business.AllowCustomerAddons,
                        business.ShowNamesOnTv,
                        business.LogoId))
                    .SingleAsync(token),
                cancellationToken),
            photos.PublicFolder(access.BusinessId));

    private static async Task<IResult> SaveAsync(
        BusinessSettings request, CurrentAccess access, AppDbContext db, TimeProvider clock, CancellationToken cancellationToken)
    {
        if (NameRules.FindProblem(request.Name, MaxNameLength) is { } problem)
        {
            return Problems.Invalid(problem);
        }

        var businessId = access.BusinessId;
        var now = clock.GetUtcNow();
        return await db.InTransactionAsync(
            async token =>
            {
                if (request.LogoId is { } logoId
                    && !await db.Set<Photo>().AnyAsync(photo => photo.Id == logoId && photo.Status == PhotoStatus.Ready, token))
                {
                    return Problems.NotFound("No encontramos ese logo");
                }

                // Apagar el PIN también cierra lo que se abrió con él.
                if (!request.PinEnabled)
                {
                    await db.Set<UserSession>()
                        .Where(session => session.Method == SignInMethod.Pin && session.RevokedAt == null)
                        .ExecuteUpdateAsync(set => set.SetProperty(session => session.RevokedAt, now), token);
                }

                await db.Set<Business>()
                    .Where(business => business.Id == businessId)
                    .ExecuteUpdateAsync(
                        set => set
                            .SetProperty(business => business.Name, request.Name.Trim())
                            .SetProperty(business => business.PinEnabled, request.PinEnabled)
                            .SetProperty(business => business.CashierCanRefund, request.CashierCanRefund)
                            .SetProperty(business => business.CashierSeesDifference, request.CashierSeesDifference)
                            .SetProperty(business => business.AllowCustomerAddons, request.AllowCustomerAddons)
                            .SetProperty(business => business.ShowNamesOnTv, request.ShowNamesOnTv)
                            .SetProperty(business => business.LogoId, request.LogoId),
                        token);
                return Results.NoContent();
            },
            cancellationToken);
    }
}
