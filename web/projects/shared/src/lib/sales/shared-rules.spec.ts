import cash from '../../../../../../rules/cash.json';
import commands from '../../../../../../rules/commands.json';
import offline from '../../../../../../rules/offline.json';
import options from '../../../../../../rules/options.json';
import prices from '../../../../../../rules/prices.json';
import rejections from '../../../../../../rules/rejections.json';
import workedTime from '../../../../../../rules/worked-time.json';
import { OFFLINE_PERMISSIONS } from '../access/offline-permissions';
import { workedMinutes } from './attendance-rules';
import { CountedPayment, expectedTotals } from './cash-rules';
import { COMMAND_RULES } from './commands';
import { unitPrice } from './money';
import { optionLabel } from './order-rules';
import { REJECTIONS } from './rejections';
import { CashMovement, OptionGroupKind } from './state';

interface CashCase {
  readonly name: string;
  readonly openingCash: number;
  readonly payments: readonly (Omit<CountedPayment, 'voidedAt'> & { readonly voided?: boolean })[];
  readonly movements: readonly Pick<CashMovement, 'kind' | 'amount'>[];
  readonly expected: { readonly cash: number; readonly card: number; readonly transfer: number };
}

describe('Reglas que la API calcula igual', () => {
  it('son veinte cortes hechos a mano', () => {
    expect(cash).toHaveLength(20);
  });

  it.each(cash as unknown as readonly CashCase[])('Corte: $name', (data) => {
    const payments = data.payments.map((payment) => ({
      ...payment,
      voidedAt: payment.voided === true ? '2026-12-20T20:00:00Z' : null,
    }));
    expect(expectedTotals(data.openingCash, payments, data.movements)).toEqual(data.expected);
  });

  it.each(prices)('Precio: $name', ({ basePrice, optionDeltas, expected }) => {
    expect(unitPrice(basePrice, optionDeltas)).toBe(expected);
  });

  it.each(options)('Opción: $expected', ({ name, kind, expected }) => {
    expect(optionLabel({ name, kind: kind as OptionGroupKind })).toBe(expected);
  });

  it.each(workedTime)('Horas: $name', ({ from, to, minutes }) => {
    expect(workedMinutes(from, to)).toBe(minutes);
  });

  it('los motivos de rechazo dicen lo mismo', () => {
    expect(REJECTIONS).toEqual(rejections.device);
  });

  it('sin internet cada pantalla permite lo mismo', () => {
    expect(OFFLINE_PERMISSIONS).toEqual(offline);
  });

  it('los 19 comandos piden lo mismo', () => {
    const rules = Object.entries(COMMAND_RULES).map(([type, rule]) => ({ type, ...rule }));
    expect(rules).toEqual(commands);
  });
});
