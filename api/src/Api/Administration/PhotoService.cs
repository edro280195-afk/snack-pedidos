using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Api.Administration;

/// <summary>El celular sube la foto directo al espacio privado; aquí se da el permiso, se revisa y se publica.</summary>
public sealed class PhotoService(
    AppDbContext db, CurrentAccess access, PhotoStorage storage, PhotoProcessor processor, TimeProvider clock)
{
    /// <summary>La app manda menos de 400 KB. El margen es para equipos que solo saben guardar en JPG.</summary>
    public const long MaxSize = 1024 * 1024;

    private static readonly string[] AcceptedTypes = ["image/webp", "image/jpeg"];

    public async Task<IResult> StartAsync(StartPhotoRequest request, CancellationToken cancellationToken)
    {
        if (!AcceptedTypes.Contains(request.ContentType))
        {
            return Problems.Invalid("Ese archivo no es una foto. Elige otra.", "photo_rejected");
        }

        if (request.Size is <= 0 or > MaxSize)
        {
            return Problems.Invalid("La foto pesa demasiado. Elige otra.", "photo_rejected");
        }

        var photo = new Photo { Status = PhotoStatus.Uploading, CreatedAt = clock.GetUtcNow() };
        await db.InTransactionAsync(
            async token =>
            {
                db.Add(photo);
                return await db.SaveChangesAsync(token);
            },
            cancellationToken);
        return Results.Ok(new StartPhotoResponse(
            photo.Id, await storage.SignUploadAsync(access.BusinessId, photo.Id, request.ContentType, request.Size)));
    }

    /// <summary>Repetir la llamada con una foto ya publicada regresa lo mismo, por si la respuesta se perdió.</summary>
    public async Task<IResult> CompleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var photo = await db.InTransactionAsync(
            token => db.Set<Photo>().AsNoTracking().SingleOrDefaultAsync(entity => entity.Id == id, token), cancellationToken);
        switch (photo)
        {
            case null:
                return Problems.NotFound("No encontramos esa foto");
            case { Status: PhotoStatus.Ready }:
                return Results.Ok(new PhotoResponse(photo.Id, photo.DominantColor!));
            case { Status: PhotoStatus.Rejected }:
                return Rejected(photo.RejectReason!);
        }

        var businessId = access.BusinessId;
        if (await storage.ReadUploadAsync(businessId, id, MaxSize, cancellationToken) is not { } file)
        {
            return Problems.Conflict("photo_not_uploaded", "No llegó la foto. Intenta otra vez.");
        }

        var (processed, problem) = await processor.ProcessAsync(file, cancellationToken);
        if (processed is null)
        {
            await SaveAsync(set => set
                .SetProperty(entity => entity.Status, PhotoStatus.Rejected)
                .SetProperty(entity => entity.RejectReason, problem));
            await storage.DeleteUploadAsync(businessId, id, cancellationToken);
            return Rejected(problem!);
        }

        await storage.PublishAsync(businessId, id, processed.Files, cancellationToken);
        await SaveAsync(set => set
            .SetProperty(entity => entity.Status, PhotoStatus.Ready)
            .SetProperty(entity => entity.DominantColor, processed.Color)
            .SetProperty(entity => entity.Width, processed.Width)
            .SetProperty(entity => entity.Height, processed.Height));
        await storage.DeleteUploadAsync(businessId, id, cancellationToken);
        return Results.Ok(new PhotoResponse(id, processed.Color));

        Task<int> SaveAsync(Action<Microsoft.EntityFrameworkCore.Query.UpdateSettersBuilder<Photo>> change) =>
            db.InTransactionAsync(
                token => db.Set<Photo>().Where(entity => entity.Id == id).ExecuteUpdateAsync(change, token), cancellationToken);
    }

    private static IResult Rejected(string reason) => Problems.Invalid(reason, "photo_rejected");
}
