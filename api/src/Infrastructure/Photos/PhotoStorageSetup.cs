using Amazon.S3;
using Amazon.S3.Model;
using SnackPedidos.Infrastructure.Access;

namespace SnackPedidos.Infrastructure.Photos;

/// <summary>Deja listos los dos espacios. Se puede repetir sin problema.</summary>
public static class PhotoStorageSetup
{
    public static async Task PrepareAsync(PhotoStorageSettings settings, IReadOnlyList<string> appOrigins, CancellationToken cancellationToken)
    {
        using var client = PhotoStorage.CreateClient(settings);
        var existing = (await client.ListBucketsAsync(cancellationToken)).Buckets?.Select(bucket => bucket.BucketName).ToHashSet() ?? [];
        foreach (var bucket in new[] { settings.UploadsBucket, settings.PhotosBucket }.Where(bucket => !existing.Contains(bucket)))
        {
            await client.PutBucketAsync(new PutBucketRequest { BucketName = bucket }, cancellationToken);
        }

        // El celular sube directo aquí, y el navegador solo lo permite desde nuestras apps.
        await client.PutCORSConfigurationAsync(
            new PutCORSConfigurationRequest
            {
                BucketName = settings.UploadsBucket,
                Configuration = new CORSConfiguration
                {
                    Rules =
                    [
                        new CORSRule
                        {
                            AllowedOrigins = [.. appOrigins, InstalledApp.Origin],
                            AllowedMethods = ["PUT"],
                            AllowedHeaders = ["content-type"],
                            MaxAgeSeconds = 3600,
                        },
                    ],
                },
            },
            cancellationToken);

        // Lo que se subió y nadie terminó se borra solo al día siguiente.
        await client.PutLifecycleConfigurationAsync(
            new PutLifecycleConfigurationRequest
            {
                BucketName = settings.UploadsBucket,
                Configuration = new LifecycleConfiguration
                {
                    Rules =
                    [
                        new LifecycleRule
                        {
                            Id = "vaciar-subidas",
                            Status = LifecycleRuleStatus.Enabled,
                            Filter = new LifecycleFilter { LifecycleFilterPredicate = new LifecyclePrefixPredicate { Prefix = "b/" } },
                            Expiration = new LifecycleRuleExpiration { Days = 1 },
                        },
                    ],
                },
            },
            cancellationToken);

        // En Cloudflare el espacio público se abre desde su panel, con un dominio propio.
        if (settings.IsLocal)
        {
            await client.PutBucketPolicyAsync(
                settings.PhotosBucket,
                $$"""
                {
                  "Version": "2012-10-17",
                  "Statement": [{
                    "Effect": "Allow",
                    "Principal": { "AWS": ["*"] },
                    "Action": ["s3:GetObject"],
                    "Resource": ["arn:aws:s3:::{{settings.PhotosBucket}}/*"]
                  }]
                }
                """,
                cancellationToken);
        }
    }
}
