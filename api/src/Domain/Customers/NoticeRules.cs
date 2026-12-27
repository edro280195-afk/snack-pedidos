namespace SnackPedidos.Domain.Customers;

/// <summary>Cuándo y cuántas veces se avisa que un pedido está listo.</summary>
public static class NoticeRules
{
    /// <summary>"¡Antojo listo!" una vez, y otra si después se agregó algo.</summary>
    public const int MaxPerOrder = 2;

    public const int MaxAttempts = 3;

    /// <summary>Margen para deshacer un toque equivocado antes de que el cliente se entere.</summary>
    public static readonly TimeSpan Delay = TimeSpan.FromSeconds(10);

    /// <summary>Un aviso atrasado confunde más de lo que ayuda.</summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(20);

    /// <summary>Espera después de cada intento fallido.</summary>
    public static TimeSpan WaitAfter(int attempt) => attempt <= 1 ? TimeSpan.FromSeconds(5) : TimeSpan.FromSeconds(30);
}
