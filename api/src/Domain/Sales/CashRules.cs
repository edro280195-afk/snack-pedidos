namespace SnackPedidos.Domain.Sales;

/// <summary>Cuánto debe haber de cada forma de pago.</summary>
public sealed record DayTotals(decimal Cash, decimal Card, decimal Transfer);

/// <summary>La fórmula del corte. La tableta calcula lo mismo: rules/cash.json lo comprueba.</summary>
public static class CashRules
{
    public static DayTotals Expected(decimal openingCash, IEnumerable<Payment> payments, IEnumerable<CashMovement> movements)
    {
        decimal cash = openingCash, card = 0, transfer = 0;
        foreach (var payment in payments.Where(payment => payment.VoidedAt is null))
        {
            var amount = payment.Kind == PaymentKind.Payment ? payment.Amount : -payment.Amount;
            switch (payment.Method)
            {
                case PaymentMethod.Cash:
                    cash += amount;
                    break;
                case PaymentMethod.Card:
                    card += amount;
                    break;
                default:
                    transfer += amount;
                    break;
            }
        }

        cash += movements.Sum(movement => movement.Kind == CashMovementKind.In ? movement.Amount : -movement.Amount);
        return new DayTotals(cash, card, transfer);
    }
}
