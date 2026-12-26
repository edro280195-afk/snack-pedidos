namespace SnackPedidos.Domain.Platform;

/// <summary>Colores para reconocer a cada persona de un vistazo. La app sabe qué tono dibujar con cada nombre.</summary>
public static class StaffColors
{
    private static readonly string[] All = ["elote", "agua", "durazno", "limon", "uva", "cielo"];

    /// <summary>Reparte los colores en orden para que las primeras seis personas no repitan.</summary>
    public static string ForPosition(int position) => All[position % All.Length];
}
