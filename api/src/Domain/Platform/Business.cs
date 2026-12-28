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

    /// <summary>Lo que quedó escrito. Si ya venció lo dice <see cref="PlanState"/>, según las fechas.</summary>
    public PlanStatus PlanStatus { get; set; } = PlanStatus.Practice;

    /// <summary>Cuando el dueño tocó "Empezar". Lo que se vendió antes fue de práctica.</summary>
    public DateTimeOffset? PracticeEndedAt { get; set; }

    public DateTimeOffset? TrialStartedAt { get; set; }
    public DateTimeOffset? TrialEndsAt { get; set; }
    public DateTimeOffset? PaidUntil { get; set; }
    public required string VapidPublicKey { get; set; }
    public required string VapidPrivateKeyEncrypted { get; set; }

    /// <summary>Hasta qué paso llegó el dueño en el arranque guiado. Cero si no lo ha abierto.</summary>
    public int OnboardingStep { get; set; }

    /// <summary>El menú salió de la plantilla y el dueño todavía no revisa cuánto cuesta cada cosa.</summary>
    public bool HasSamplePrices { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Una tableta sin internet puede mandar después lo que se hizo mientras todavía se practicaba.</summary>
    public bool IsPracticeAt(DateTimeOffset at) => PracticeEndedAt is not { } ended || at < ended;
}
