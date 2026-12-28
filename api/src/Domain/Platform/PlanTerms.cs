namespace SnackPedidos.Domain.Platform;

/// <summary>Cuánto cuesta y cuánto dura cada etapa. Es un solo plan para todos los negocios.</summary>
public sealed record PlanTerms(decimal MonthlyPrice, int TrialDays, int GraceDays);
