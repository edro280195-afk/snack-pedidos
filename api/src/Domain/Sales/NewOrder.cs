using SnackPedidos.Domain.Catalog;

namespace SnackPedidos.Domain.Sales;

/// <summary>Quién hizo el cambio, desde qué equipo y a qué hora.</summary>
/// <param name="SignedIn">El servidor confirmó que esa persona había entrado en ese equipo.</param>
public sealed record Actor(Guid StaffMemberId, Guid DeviceId, bool SignedIn, DateTimeOffset At);

public sealed record NewOrder(
    Guid Id, Guid SalesDayId, int Folio, string? FolioLetter, string PublicToken, string? CustomerName, bool IsPractice);

/// <summary>Producto con lo que decía el menú al pedirlo. A partir de aquí el menú ya no lo cambia.</summary>
/// <param name="MenuPrice">El precio del menú, solo si no es el que se cobró.</param>
public sealed record NewItem(
    Guid Id,
    Guid ProductId,
    Guid CategoryId,
    string ProductName,
    Guid? PhotoId,
    decimal UnitPrice,
    IReadOnlyList<NewOption> Options,
    decimal? MenuPrice = null);

public sealed record NewOption(Guid OptionItemId, string Name, OptionGroupKind Kind, decimal PriceDelta);

public sealed record NewPayment(Guid Id, PaymentMethod Method, decimal Amount, decimal? Tendered, bool Verified);
