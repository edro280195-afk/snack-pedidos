using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Administration;

public sealed record BusinessSettings(string Name, bool PinEnabled, bool CashierCanRefund, bool CashierSeesDifference);

public static class SettingsEndpoints
{
    private const int MaxNameLength = 60;

    public static void MapSettings(this IEndpointRouteBuilder routes)
    {
        var settings = routes.MapGroup("/api/admin/settings").RequirePermission(Permission.ManageBusiness).AddEndpointFilter<AnnounceChange>();
        settings.MapGet("/", (CurrentAccess access) =>
        {
            var business = access.Business!;
            return new BusinessSettings(business.Name, business.PinEnabled, business.CashierCanRefund, business.CashierSeesDifference);
        });
        settings.MapPut("/", SaveAsync);
    }

    private static async Task<IResult> SaveAsync(
        BusinessSettings request, CurrentAccess access, AppDbContext db, TimeProvider clock, CancellationToken cancellationToken)
    {
        if (NameRules.FindProblem(request.Name, MaxNameLength) is { } problem)
        {
            return Problems.Invalid(problem);
        }

        var businessId = access.BusinessId;
        var now = clock.GetUtcNow();
        await db.InTransactionAsync(
            async token =>
            {
                // Apagar el PIN también cierra lo que se abrió con él.
                if (!request.PinEnabled)
                {
                    await db.Set<UserSession>()
                        .Where(session => session.Method == SignInMethod.Pin && session.RevokedAt == null)
                        .ExecuteUpdateAsync(set => set.SetProperty(session => session.RevokedAt, now), token);
                }

                return await db.Set<Business>()
                    .Where(business => business.Id == businessId)
                    .ExecuteUpdateAsync(
                        set => set
                            .SetProperty(business => business.Name, request.Name.Trim())
                            .SetProperty(business => business.PinEnabled, request.PinEnabled)
                            .SetProperty(business => business.CashierCanRefund, request.CashierCanRefund)
                            .SetProperty(business => business.CashierSeesDifference, request.CashierSeesDifference),
                        token);
            },
            cancellationToken);
        return Results.NoContent();
    }
}
