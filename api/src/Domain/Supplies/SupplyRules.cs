using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

/// <summary>Lo que se revisa al guardar insumos y proveedores. Regresa el texto para la persona, o nulo si está bien.</summary>
public static class SupplyRules
{
    public const int MaxNameLength = 40;
    public const int MaxPurchaseUnitLength = 20;
    public const int MaxPhoneLength = 20;
    public const int MaxAddressLength = 160;
    public const int MaxNoteLength = 200;

    /// <summary>Una tonelada en gramos. Detiene un error de captura.</summary>
    public const decimal MaxQuantity = 1_000_000;

    private const string QuantityProblem = "Revisa la cantidad.";

    public static bool IsQuantity(decimal quantity) => quantity is >= 0 and <= MaxQuantity && decimal.Round(quantity, 3) == quantity;

    public static bool IsPositiveQuantity(decimal quantity) => quantity > 0 && IsQuantity(quantity);

    public static string? FindProblem(string name, string? purchaseUnitName, decimal? purchaseUnitQuantity, decimal minStock) =>
        NameRules.FindProblem(name, MaxNameLength)
        ?? (purchaseUnitName is null != purchaseUnitQuantity is null ? "Escribe cómo se compra y cuánto trae." : null)
        ?? (purchaseUnitName is null ? null : FindPurchaseUnitProblem(purchaseUnitName, purchaseUnitQuantity!.Value))
        ?? FindQuantityProblem(minStock);

    public static string? FindQuantityProblem(decimal quantity) => IsQuantity(quantity) ? null : QuantityProblem;

    public static string? FindSupplierProblem(string name, string? contactName, string? phone, IReadOnlyCollection<int> visitDays) =>
        NameRules.FindProblem(name, MaxNameLength)
        ?? (contactName is null || NameRules.FindProblem(contactName, MaxNameLength) is null ? null : "Revisa el nombre del contacto.")
        ?? (phone is null || IsPhone(phone) ? null : "Revisa el teléfono.")
        ?? (visitDays.All(day => day is >= 0 and <= 6) ? null : "Revisa los días.");

    public static string? FindPlaceProblem(string? address, decimal? latitude, decimal? longitude, string? note) =>
        latitude is null != longitude is null || (latitude is { } north && longitude is { } east && !MapPoints.IsInMexico(north, east))
            ? "Ese punto no está en México. Revisa la ubicación."
        : address is not null && (address.Length > MaxAddressLength || address.Any(char.IsControl))
            ? $"La dirección lleva hasta {MaxAddressLength} letras."
        : note is not null && (note.Length > MaxNoteLength || note.Any(letter => char.IsControl(letter) && letter != '\n'))
            ? $"La nota lleva hasta {MaxNoteLength} letras."
        : null;

    private static string? FindPurchaseUnitProblem(string name, decimal quantity) =>
        name.Trim().Length is 0 or > MaxPurchaseUnitLength || name.Any(char.IsControl) ? $"Cómo se compra lleva hasta {MaxPurchaseUnitLength} letras."
        : IsPositiveQuantity(quantity) ? null
        : "Escribe cuánto trae.";

    /// <summary>Se acepta como lo escriban: "899 123 4567", "+52 (899) 123-4567".</summary>
    private static bool IsPhone(string phone) =>
        phone.Length <= MaxPhoneLength
        && phone.Count(char.IsAsciiDigit) is >= 7 and <= 15
        && phone.All(character => char.IsAsciiDigit(character) || character is ' ' or '+' or '-' or '(' or ')' or '.');
}
