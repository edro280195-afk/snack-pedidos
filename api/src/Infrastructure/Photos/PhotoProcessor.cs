using SkiaSharp;

namespace SnackPedidos.Infrastructure.Photos;

/// <param name="Files">Las medidas publicables, ya sin ubicación ni datos de la cámara.</param>
/// <param name="Color">Color que más se repite, "#c8a24b". Se ve mientras carga la foto.</param>
public sealed record ProcessedPhoto(IReadOnlyDictionary<string, byte[]> Files, string Color, int Width, int Height);

/// <summary>
/// Revisa que lo recibido sea de verdad una foto y la vuelve a generar. Nunca se publica el archivo original: lo que
/// trajera escondido se queda fuera.
/// </summary>
public sealed class PhotoProcessor : IDisposable
{
    public const int MinSide = 600;
    private const int MaxSide = 3000;
    private const int Quality = 80;
    private static readonly SKSamplingOptions Smooth = new(SKCubicResampler.Mitchell);

    // Abrir una foto usa varios MB. De dos en dos no se llena la memoria aunque suban veinte juntas.
    private readonly SemaphoreSlim _turns = new(2);

    /// <returns>La foto lista, o el texto que explica por qué no sirve.</returns>
    public async Task<(ProcessedPhoto? Photo, string? Problem)> ProcessAsync(byte[] file, CancellationToken cancellationToken)
    {
        await _turns.WaitAsync(cancellationToken);
        try
        {
            return await Task.Run(() => Process(file), cancellationToken);
        }
        finally
        {
            _turns.Release();
        }
    }

    public void Dispose() => _turns.Dispose();

    private static (ProcessedPhoto? Photo, string? Problem) Process(byte[] file)
    {
        const string notAPhoto = "Ese archivo no es una foto. Elige otra.";
        using var data = SKData.CreateCopy(file);

        // Aquí solo se lee el encabezado. Una imagen enorme se rechaza antes de abrirla.
        using var codec = SKCodec.Create(data);
        if (codec is null || codec.EncodedFormat is not (SKEncodedImageFormat.Webp or SKEncodedImageFormat.Jpeg))
        {
            return (null, notAPhoto);
        }

        var (width, height) = (codec.Info.Width, codec.Info.Height);
        if (Math.Min(width, height) < MinSide)
        {
            return (null, "La foto es muy chica. Toma otra.");
        }

        if (Math.Max(width, height) > MaxSide)
        {
            return (null, "La foto es demasiado grande. Elige otra.");
        }

        using var color = SKColorSpace.CreateSrgb();
        using var original = new SKBitmap(new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Premul, color));
        if (codec.GetPixels(original.Info, original.GetPixels()) != SKCodecResult.Success)
        {
            return (null, notAPhoto);
        }

        var files = new Dictionary<string, byte[]>();
        var dominant = Publish(original, Math.Min(width, height), Math.Min(width, height), PhotoFiles.Sizes, size => (PhotoFiles.Square(size), size));
        if (PhotoFiles.IsWide(width, height))
        {
            var across = Math.Min(width, height * 16 / 9);
            Publish(original, across, across * 9 / 16, PhotoFiles.WideSizes, size => (PhotoFiles.Wide(size), size * 9 / 16));
        }

        return (new ProcessedPhoto(files, dominant, width, height), null);

        // Recorta al centro y guarda cada medida. De mayor a menor, cada una sale de la anterior: queda más nítida y cuesta menos.
        string Publish(SKBitmap photo, int cropWidth, int cropHeight, IReadOnlyList<int> sizes, Func<int, (string Name, int Height)> describe)
        {
            using var cropped = new SKBitmap();
            photo.ExtractSubset(cropped, SKRectI.Create((width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight));
            var current = cropped;
            var steps = new List<SKBitmap>();
            try
            {
                foreach (var size in sizes.OrderDescending())
                {
                    var (name, tall) = describe(size);
                    current = current.Resize(current.Info.WithSize(size, tall), Smooth);
                    steps.Add(current);
                    using var image = SKImage.FromBitmap(current);
                    using var encoded = image.Encode(SKEncodedImageFormat.Webp, Quality);
                    files.Add(name, encoded.ToArray());
                }

                return DominantColor(current);
            }
            finally
            {
                steps.ForEach(step => step.Dispose());
            }
        }
    }

    /// <summary>Junta los colores parecidos y promedia el grupo más grande.</summary>
    private static string DominantColor(SKBitmap photo)
    {
        var largest = photo.Pixels
            .GroupBy(pixel => (pixel.Red >> 5, pixel.Green >> 5, pixel.Blue >> 5))
            .MaxBy(group => group.Count())!;
        return $"#{Average(pixel => pixel.Red)}{Average(pixel => pixel.Green)}{Average(pixel => pixel.Blue)}";

        string Average(Func<SKColor, byte> channel) => ((int)largest.Average(pixel => channel(pixel))).ToString("x2", null);
    }
}
