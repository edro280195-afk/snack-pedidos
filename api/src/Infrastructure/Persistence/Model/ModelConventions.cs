using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using SnackPedidos.Domain.Common;
using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Infrastructure.Persistence.Model;

internal static class ModelConventions
{
    /// <summary>
    /// Relación compuesta (business_id, id). La base rechaza ligar datos de dos negocios distintos.
    /// </summary>
    public static void BelongsTo<TPrincipal>(this EntityTypeBuilder builder, string foreignKey)
        where TPrincipal : BusinessEntity =>
        builder.HasOne(typeof(TPrincipal), null)
            .WithMany((string?)null)
            .HasForeignKey(nameof(IBusinessOwned.BusinessId), foreignKey)
            .HasPrincipalKey(nameof(IBusinessOwned.BusinessId), nameof(Entity.Id))
            .OnDelete(DeleteBehavior.Restrict);

    public static void Apply(ModelBuilder modelBuilder)
    {
        foreach (var entity in modelBuilder.Model.GetEntityTypes().ToList())
        {
            entity.SetTableName(ToSnakeCase(entity.ClrType.Name));

            if (typeof(BusinessEntity).IsAssignableFrom(entity.ClrType))
            {
                modelBuilder.Entity(entity.ClrType)
                    .HasOne(typeof(Business), null)
                    .WithMany((string?)null)
                    .HasForeignKey(nameof(IBusinessOwned.BusinessId))
                    .OnDelete(DeleteBehavior.Restrict);
            }

            foreach (var property in entity.GetProperties().ToList())
            {
                StoreEnumAsText(entity, property);
            }
        }
    }

    public static string ToSnakeCase(string name)
    {
        var text = new StringBuilder(name.Length + 4);
        foreach (var character in name)
        {
            if (char.IsUpper(character) && text.Length > 0)
            {
                text.Append('_');
            }

            text.Append(char.ToLowerInvariant(character));
        }

        return text.ToString();
    }

    private static void StoreEnumAsText(IMutableEntityType entity, IMutableProperty property)
    {
        var type = Nullable.GetUnderlyingType(property.ClrType) ?? property.ClrType;
        if (!type.IsEnum || type == typeof(DayOfWeek))
        {
            return;
        }

        property.SetValueConverter((ValueConverter)Activator.CreateInstance(typeof(SnakeCaseEnumConverter<>).MakeGenericType(type))!);
        var values = string.Join(", ", Enum.GetNames(type).Select(name => $"'{ToSnakeCase(name)}'"));
        var column = property.GetColumnName();
        entity.AddCheckConstraint($"ck_{entity.GetTableName()}_{column}", $"{column} IN ({values})");
    }
}

/// <summary>Guarda PastDue como past_due, para que la base se lea sin conocer el código.</summary>
internal sealed class SnakeCaseEnumConverter<TEnum>() : ValueConverter<TEnum, string>(
    value => ModelConventions.ToSnakeCase(value.ToString()),
    text => Enum.Parse<TEnum>(text.Replace("_", string.Empty), true))
    where TEnum : struct, Enum;
