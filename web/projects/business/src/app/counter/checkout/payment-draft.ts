import { PaymentMethod, PaymentPayload, subtractMoney, sumMoney } from 'shared';

/** Los billetes de "¿Con cuánto paga?". Se suman al tocarlos. */
export const BILLS = [50, 100, 200, 500, 1000] as const;

/** Un pago ya completo, todavía sin mandar. */
export interface PaymentPart {
  readonly method: PaymentMethod;
  readonly amount: number;
  /** Con cuánto pagó, solo en efectivo. */
  readonly tendered: number | null;
  readonly verified: boolean;
}

/** El cobro mientras se captura: lo que ya se dividió y el pago que se está haciendo. */
export interface PaymentDraft {
  readonly due: number;
  readonly parts: readonly PaymentPart[];
  readonly splitting: boolean;
  readonly method: PaymentMethod;
  /** Al dividir, cuánto cubre este pago. Vacío: todo lo que falta. */
  readonly amount: number | null;
  readonly tendered: number | null;
  /** Lo recibido se armó con billetes: el siguiente se suma. Si no, el billete empieza de cero. */
  readonly withBills: boolean;
  /** Tarjeta: ya pasó. Transferencia: ya cayó, o se revisa después. */
  readonly confirmation: 'done' | 'later' | null;
}

const BLANK = {
  method: 'cash',
  amount: null,
  tendered: null,
  withBills: false,
  confirmation: null,
} as const;

export function startPayment(due: number): PaymentDraft {
  return { due, parts: [], splitting: false, ...BLANK };
}

/** Lo que falta por cubrir, sin contar el pago que se está haciendo. */
export function remaining(draft: PaymentDraft): number {
  return subtractMoney(draft.due, sumMoney(...draft.parts.map((part) => part.amount)));
}

export function currentAmount(draft: PaymentDraft): number {
  const left = remaining(draft);
  return draft.splitting && draft.amount !== null ? Math.min(draft.amount, left) : left;
}

/** Cambio que hay que dar. Negativo: falta dinero. Vacío: todavía no se dice con cuánto paga. */
export function changeDue(draft: PaymentDraft): number | null {
  return draft.method === 'cash' && draft.tendered !== null
    ? subtractMoney(draft.tendered, currentAmount(draft))
    : null;
}

export function chooseMethod(draft: PaymentDraft, method: PaymentMethod): PaymentDraft {
  return method === draft.method ? draft : { ...draft, ...BLANK, method, amount: draft.amount };
}

export function addBill(draft: PaymentDraft, bill: number): PaymentDraft {
  const before = draft.withBills ? (draft.tendered ?? 0) : 0;
  return { ...draft, tendered: sumMoney(before, bill), withBills: true };
}

export function setTendered(draft: PaymentDraft, tendered: number | null): PaymentDraft {
  return { ...draft, tendered, withBills: false };
}

/** Cambiar cuánto cubre este pago invalida lo que ya se había dicho de él. */
export function setAmount(draft: PaymentDraft, amount: number | null): PaymentDraft {
  return { ...draft, ...BLANK, method: draft.method, amount };
}

/** El pago que se está haciendo, si ya está completo. */
export function currentPart(draft: PaymentDraft): PaymentPart | null {
  const amount = currentAmount(draft);
  if (amount <= 0) {
    return null;
  }

  if (draft.method === 'cash') {
    const tendered = draft.tendered ?? 0;
    return tendered >= amount ? { method: 'cash', amount, tendered, verified: true } : null;
  }

  return draft.confirmation === null
    ? null
    : {
        method: draft.method,
        amount,
        tendered: null,
        verified: draft.confirmation === 'done',
      };
}

/** Guarda el pago actual y empieza el siguiente. */
export function addPart(draft: PaymentDraft): PaymentDraft {
  const part = currentPart(draft);
  return part === null ? draft : { ...draft, ...BLANK, parts: [...draft.parts, part] };
}

export function removePart(draft: PaymentDraft, index: number): PaymentDraft {
  return { ...draft, ...BLANK, parts: draft.parts.filter((_, position) => position !== index) };
}

export function split(draft: PaymentDraft): PaymentDraft {
  return { ...draft, ...BLANK, splitting: true };
}

export function stopSplitting(draft: PaymentDraft): PaymentDraft {
  return startPayment(draft.due);
}

/** Todos los pagos, si con ellos queda cubierto el total. */
export function completeParts(draft: PaymentDraft): readonly PaymentPart[] | null {
  if (remaining(draft) === 0) {
    return draft.parts;
  }

  const part = currentPart(draft);
  return part?.amount === remaining(draft) ? [...draft.parts, part] : null;
}

export function totalChange(parts: readonly PaymentPart[]): number {
  return sumMoney(
    ...parts.map((part) =>
      part.tendered === null ? 0 : subtractMoney(part.tendered, part.amount),
    ),
  );
}

export function toPayload(part: PaymentPart): PaymentPayload {
  return { paymentId: crypto.randomUUID(), ...part };
}
