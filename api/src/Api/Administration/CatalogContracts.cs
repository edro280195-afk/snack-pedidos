using SnackPedidos.Domain.Catalog;

namespace SnackPedidos.Api.Administration;

/// <param name="PhotosUrl">Carpeta de las fotos. La de un producto es "(carpeta)/(photoId)-320.webp".</param>
public sealed record AdminCatalog(
    string PhotosUrl,
    IReadOnlyList<AdminCategory> Categories,
    IReadOnlyList<AdminProduct> Products,
    IReadOnlyList<AdminOptionGroup> OptionGroups);

public sealed record AdminCategory(Guid Id, string Name, string ArtKey, bool Active);

/// <param name="Cost">Lo que cuesta hacerlo. No sale de Administración: ni el mostrador ni el cliente lo reciben.</param>
public sealed record AdminProduct(
    Guid Id,
    Guid CategoryId,
    string Name,
    decimal BasePrice,
    decimal? Cost,
    Guid? PhotoId,
    string? PhotoColor,
    bool Available,
    bool Active,
    IReadOnlyList<Guid> OptionGroupIds);

public sealed record AdminOptionGroup(
    Guid Id, string Name, OptionGroupKind Kind, int MaxSelect, bool Active, IReadOnlyList<AdminOption> Options);

public sealed record AdminOption(Guid Id, string Name, decimal PriceDelta, bool IsDefault);

public sealed record SaveCategoryRequest(string Name, string ArtKey, bool Active = true);

/// <param name="OptionGroupIds">En el orden en que se van a preguntar.</param>
/// <param name="Available">
/// Vacío si no se tocó: así, cambiar el precio no borra el "Agotado" que otra pantalla acaba de marcar.
/// </param>
public sealed record SaveProductRequest(
    Guid CategoryId,
    string Name,
    decimal BasePrice,
    IReadOnlyList<Guid> OptionGroupIds,
    Guid? PhotoId = null,
    bool? Available = null,
    bool Active = true,
    decimal? Cost = null);

/// <param name="MaxSelect">Solo cuenta en los extras: cuántos se pueden elegir.</param>
public sealed record SaveOptionGroupRequest(
    string Name, OptionGroupKind Kind, IReadOnlyList<SaveOptionRequest> Options, int MaxSelect = 1, bool Active = true);

/// <param name="Id">Vacío si es nueva. Las que ya no vengan en la lista dejan de ofrecerse.</param>
/// <param name="CopyOf">
/// La opción de la que salió, al hacer una copia para un solo producto. Así gasta los mismos insumos que la original.
/// </param>
public sealed record SaveOptionRequest(Guid? Id, string Name, decimal PriceDelta = 0, bool IsDefault = false, Guid? CopyOf = null);

public sealed record SortRequest(IReadOnlyList<Guid> Ids);

public sealed record ProductPhotoRequest(Guid? PhotoId);

public sealed record ProductAvailableRequest(bool Available);

public sealed record CreatedResponse(Guid Id);

/// <param name="Size">Bytes exactos que se van a subir.</param>
public sealed record StartPhotoRequest(string ContentType, long Size);

/// <param name="UploadUrl">Sirve una vez, para ese tipo y ese tamaño, durante 5 minutos.</param>
public sealed record StartPhotoResponse(Guid Id, string UploadUrl);

public sealed record PhotoResponse(Guid Id, string Color);
