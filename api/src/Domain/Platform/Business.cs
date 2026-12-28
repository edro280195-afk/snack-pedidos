using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

public sealed class Business : Entity
{
    public required string Name { get; set; }

    /// <summary>Enlace corto del negocio, por ejemplo elotes-luna.</summary>
    public required string Slug { get; set; }

    /// <summary>Una de sus fotos publicadas.</summary>
    public Guid? LogoId { get; set; }

    public required string Timezone { get; set; }
    public int LateMinutes { get; set; } = 15;
    public bool ShowNamesOnTv { get; set; } = true;
    public bool AllowCustomerAddons { get; set; } = true;
    public bool PinEnabled { get; set; }
    public bool CashierCanRefund { get; set; }
    public bool CashierSeesDifference { get; set; } = true;
    public long Revision { get; set; }
    public long CatalogRevision { get; set; }
    public PlanStatus PlanStatus { get; set; } = PlanStatus.Practice;
    public DateTimeOffset? TrialStartedAt { get; set; }
    public DateTimeOffset? TrialEndsAt { get; set; }
    public DateTimeOffset? PaidUntil { get; set; }
    public required string VapidPublicKey { get; set; }
    public required string VapidPrivateKeyEncrypted { get; set; }
    public int OnboardingStep { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
