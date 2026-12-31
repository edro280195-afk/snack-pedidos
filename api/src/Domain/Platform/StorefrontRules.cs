using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

/// <summary>Qué tan completos deben estar los datos de una tienda para que alguien la encuentre y llegue.</summary>
public static class StorefrontRules
{
    public const int MaxAddressLength = 160;
    public const int MaxCityLength = 60;
    private const int MinAddressLength = 5;
    private const int PhoneDigits = 10;

    public static readonly IReadOnlyList<string> States =
    [
        "Aguascalientes", "Baja California", "Baja California Sur", "Campeche", "Chiapas", "Chihuahua",
        "Ciudad de México", "Coahuila", "Colima", "Durango", "Estado de México", "Guanajuato", "Guerrero", "Hidalgo",
        "Jalisco", "Michoacán", "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla", "Querétaro", "Quintana Roo",
        "San Luis Potosí", "Sinaloa", "Sonora", "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz", "Yucatán", "Zacatecas",
    ];

    public static string? FindProblem(string address, string state, string city, decimal latitude, decimal longitude, string? phone)
    {
        if (!IsText(address, MinAddressLength, MaxAddressLength))
        {
            return "Escribe la calle, el número y la colonia";
        }

        if (!States.Contains(state))
        {
            return "Elige el estado";
        }

        if (!IsText(city, 2, MaxCityLength))
        {
            return "Escribe la ciudad";
        }

        if (!MapPoints.IsInMexico(latitude, longitude))
        {
            return "Ese punto no está en México. Revisa la ubicación";
        }

        return phone is null || (phone.Length == PhoneDigits && phone.All(char.IsAsciiDigit)) ? null : "El teléfono lleva 10 números";
    }

    private static bool IsText(string text, int min, int max) =>
        text.Trim().Length >= min && text.Trim().Length <= max && !text.Any(char.IsControl);
}
