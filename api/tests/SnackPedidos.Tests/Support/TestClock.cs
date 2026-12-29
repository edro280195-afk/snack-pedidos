namespace SnackPedidos.Tests.Support;

/// <summary>Reloj real que se puede adelantar, para probar bloqueos y vencimientos sin esperar.</summary>
public sealed class TestClock : TimeProvider
{
    private TimeSpan _ahead;

    /// <summary>Cuánto antes de tiempo despiertan los temporizadores. En Linux pasa de verdad, por unos milisegundos.</summary>
    public TimeSpan WakesEarlyBy { get; set; }

    public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + _ahead;

    public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period) =>
        base.CreateTimer(callback, state, dueTime > WakesEarlyBy ? dueTime - WakesEarlyBy : dueTime, period);

    public void Advance(TimeSpan time) => _ahead += time;
}
