namespace SnackPedidos.Domain.Common;

/// <summary>Cuentas con puntos del mapa.</summary>
public static class MapPoints
{
    private const double EarthRadiusKm = 6371;

    /// <summary>Al revés o en otro país casi siempre es un error al copiar.</summary>
    public static bool IsInMexico(decimal latitude, decimal longitude) => latitude is >= 14 and <= 33 && longitude is >= -119 and <= -86;

    /// <summary>En línea recta. Alcanza para ordenar cuál queda más cerca.</summary>
    public static double DistanceKm(double fromLatitude, double fromLongitude, double toLatitude, double toLongitude)
    {
        var (latitude, longitude) = (Radians(toLatitude - fromLatitude), Radians(toLongitude - fromLongitude));
        var chord = Math.Pow(Math.Sin(latitude / 2), 2)
            + (Math.Cos(Radians(fromLatitude)) * Math.Cos(Radians(toLatitude)) * Math.Pow(Math.Sin(longitude / 2), 2));
        return 2 * EarthRadiusKm * Math.Asin(Math.Min(1, Math.Sqrt(chord)));
    }

    private static double Radians(double degrees) => degrees * Math.PI / 180;
}
