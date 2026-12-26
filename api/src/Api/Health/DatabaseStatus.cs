using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Health;

/// <summary>Recuerda la última revisión unos segundos: la ruta es pública y no debe servir para saturar la base.</summary>
public sealed class DatabaseStatus(DatabaseProbe probe, TimeProvider clock) : IDisposable
{
    private static readonly TimeSpan Validity = TimeSpan.FromSeconds(10);
    private readonly SemaphoreSlim _turn = new(1, 1);
    private DatabaseState _last;
    private DateTimeOffset _expiresAt = DateTimeOffset.MinValue;

    public async Task<DatabaseState> GetAsync(CancellationToken cancellationToken)
    {
        await _turn.WaitAsync(cancellationToken);
        try
        {
            if (clock.GetUtcNow() >= _expiresAt)
            {
                _last = await probe.CheckAsync(cancellationToken);
                _expiresAt = clock.GetUtcNow() + Validity;
            }

            return _last;
        }
        finally
        {
            _turn.Release();
        }
    }

    public void Dispose() => _turn.Dispose();
}
