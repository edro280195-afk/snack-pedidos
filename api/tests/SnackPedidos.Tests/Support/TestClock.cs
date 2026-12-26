namespace SnackPedidos.Tests.Support;

/// <summary>Reloj real que se puede adelantar, para probar bloqueos y vencimientos sin esperar.</summary>
public sealed class TestClock : TimeProvider
{
    private TimeSpan _ahead;

    public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + _ahead;

    public void Advance(TimeSpan time) => _ahead += time;
}
