using SnackPedidos.Api.Access;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Access;

namespace SnackPedidos.Api.Administration;

public static class CatalogEndpoints
{
    public static void MapCatalog(this IEndpointRouteBuilder routes)
    {
        var catalog = routes.MapGroup("/api/admin/catalog")
            .RequirePermission(Permission.ManageOperation)
            .AddEndpointFilter(new AnnounceChange(catalog: true));

        catalog.MapGet("/", async (CatalogService menu, CancellationToken cancellationToken) =>
            Results.Ok(await menu.ReadAsync(cancellationToken)));
        catalog.MapPost("/template", (CatalogService menu, CancellationToken cancellationToken) =>
            menu.UseTemplateAsync(cancellationToken));

        catalog.MapPost("/categories", (SaveCategoryRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SaveCategoryAsync(null, request, cancellationToken));
        catalog.MapPut("/categories/{id:guid}", (Guid id, SaveCategoryRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SaveCategoryAsync(id, request, cancellationToken));
        catalog.MapPut("/categories/order", (SortRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SortCategoriesAsync(request.Ids, cancellationToken));

        catalog.MapPost("/products", (SaveProductRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SaveProductAsync(null, request, cancellationToken));
        catalog.MapPut("/products/{id:guid}", (Guid id, SaveProductRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SaveProductAsync(id, request, cancellationToken));
        catalog.MapPut("/products/{id:guid}/photo", (Guid id, ProductPhotoRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SetPhotoAsync(id, request.PhotoId, cancellationToken));
        catalog.MapPut("/products/{id:guid}/available", (Guid id, ProductAvailableRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SetAvailableAsync(id, request.Available, cancellationToken));
        catalog.MapPut("/products/order", (SortRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SortProductsAsync(request.Ids, cancellationToken));

        catalog.MapPost("/option-groups", (SaveOptionGroupRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SaveOptionGroupAsync(null, request, cancellationToken));
        catalog.MapPut("/option-groups/{id:guid}", (Guid id, SaveOptionGroupRequest request, CatalogService menu, CancellationToken cancellationToken) =>
            menu.SaveOptionGroupAsync(id, request, cancellationToken));

        var photos = routes.MapGroup("/api/admin/photos").RequirePermission(Permission.ManageOperation);
        photos.MapPost("/", (StartPhotoRequest request, PhotoService service, CancellationToken cancellationToken) =>
            service.StartAsync(request, cancellationToken));
        photos.MapPost("/{id:guid}/complete", (Guid id, PhotoService service, CancellationToken cancellationToken) =>
            service.CompleteAsync(id, cancellationToken));
    }
}
