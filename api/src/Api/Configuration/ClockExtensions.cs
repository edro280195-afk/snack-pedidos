namespace SnackPedidos.Api.Configuration;

internal static class ClockExtensions
{
    /// <summary>Los temporizadores cuentan milisegundos enteros: lo que falte de uno se redondea hacia arriba.</summary>
    private static readonly TimeSpan TimerStep = TimeSpan.FromMilliseconds(1);

    /// <summary>
    /// El temporizador puede despertar unos milisegundos antes: si aún no toca, se espera lo que falta. Sin esto lo
    /// programado se quedaba guardado y nadie volvía a intentarlo.
    /// </summary>
    public static async Task WaitUntilAsync(this TimeProvider clock, DateTimeOffset due, CancellationToken cancellationToken)
    {
        for (var wait = due - clock.GetUtcNow(); wait > TimeSpan.Zero; wait = due - clock.GetUtcNow())
        {
            await Task.Delay(wait + TimerStep, clock, cancellationToken);
        }
    }
}
