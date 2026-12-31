using System.Net;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;

namespace SnackPedidos.Infrastructure.Photos;

/// <summary>Los dos espacios de Cloudflare R2, que habla el mismo idioma que Amazon S3.</summary>
public sealed class PhotoStorage(PhotoStorageSettings settings) : IDisposable
{
    private static readonly TimeSpan UploadWindow = TimeSpan.FromMinutes(5);
    private readonly AmazonS3Client _client = CreateClient(settings);

    /// <summary>Carpeta pública de un negocio. A partir de aquí la app arma la dirección de cada foto.</summary>
    public string PublicFolder(Guid businessId) => $"{settings.PublicBaseUrl}/{PhotoFiles.Folder(businessId)}";

    public string PublicUrl(Guid businessId, Guid photoId, int size) =>
        $"{settings.PublicBaseUrl}/{PhotoFiles.Published(businessId, photoId, PhotoFiles.Square(size))}";

    /// <summary>Permiso para subir un solo archivo, con ese tipo y ese tamaño exactos.</summary>
    public Task<string> SignUploadAsync(Guid businessId, Guid photoId, string contentType, long size)
    {
        var request = new GetPreSignedUrlRequest
        {
            BucketName = settings.UploadsBucket,
            Key = PhotoFiles.Upload(businessId, photoId),
            Verb = HttpVerb.PUT,
            Expires = DateTime.UtcNow.Add(UploadWindow),
            ContentType = contentType,
            Protocol = settings.IsLocal ? Protocol.HTTP : Protocol.HTTPS,
        };
        request.Headers.ContentLength = size;
        return _client.GetPreSignedURLAsync(request);
    }

    /// <returns>Nulo si no ha llegado o pesa más de lo permitido.</returns>
    public async Task<byte[]?> ReadUploadAsync(Guid businessId, Guid photoId, long maxSize, CancellationToken cancellationToken)
    {
        try
        {
            using var file = await _client.GetObjectAsync(
                settings.UploadsBucket, PhotoFiles.Upload(businessId, photoId), cancellationToken);
            if (file.ContentLength > maxSize)
            {
                return null;
            }

            using var content = new MemoryStream((int)file.ContentLength);
            await file.ResponseStream.CopyToAsync(content, cancellationToken);
            return content.ToArray();
        }
        catch (AmazonS3Exception exception) when (exception.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public Task PublishAsync(
        Guid businessId, Guid photoId, IReadOnlyDictionary<string, byte[]> files, CancellationToken cancellationToken) =>
        Task.WhenAll(files.Select(async file =>
        {
            using var content = new MemoryStream(file.Value);
            var request = new PutObjectRequest
            {
                BucketName = settings.PhotosBucket,
                Key = PhotoFiles.Published(businessId, photoId, file.Key),
                InputStream = content,
                ContentType = PhotoFiles.PublishedType,

                // R2 no entiende la firma por partes que el SDK usa por omisión.
                DisablePayloadSigning = !settings.IsLocal,
                UseChunkEncoding = false,
            };
            request.Headers.CacheControl = "public, max-age=31536000, immutable";
            await _client.PutObjectAsync(request, cancellationToken);
        }));

    public Task DeleteUploadAsync(Guid businessId, Guid photoId, CancellationToken cancellationToken) =>
        _client.DeleteObjectAsync(settings.UploadsBucket, PhotoFiles.Upload(businessId, photoId), cancellationToken);

    public void Dispose() => _client.Dispose();

    internal static AmazonS3Client CreateClient(PhotoStorageSettings settings) => new(
        new BasicAWSCredentials(settings.AccessKeyId, settings.SecretAccessKey),
        new AmazonS3Config
        {
            ServiceURL = settings.Endpoint,
            AuthenticationRegion = "auto",
            ForcePathStyle = true,
            RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
            ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
            Timeout = TimeSpan.FromSeconds(20),
            MaxErrorRetry = 2,
        });
}
