import {
  addBill,
  addPart,
  changeDue,
  chooseMethod,
  completeParts,
  currentAmount,
  PaymentDraft,
  remaining,
  removePart,
  setAmount,
  setTendered,
  split,
  startPayment,
  totalChange,
} from './payment-draft';

const confirm = (draft: PaymentDraft, confirmation: 'done' | 'later'): PaymentDraft => ({
  ...draft,
  confirmation,
});

describe('Cobrar', () => {
  it('empieza en efectivo y no deja seguir sin decir con cuánto paga', () => {
    const draft = startPayment(185);

    expect(draft.method).toBe('cash');
    expect(changeDue(draft)).toBeNull();
    expect(completeParts(draft)).toBeNull();
  });

  it('los billetes se suman y sale el cambio', () => {
    const short = addBill(addBill(startPayment(185), 100), 50);
    expect(changeDue(short)).toBe(-35);
    expect(completeParts(short)).toBeNull();

    const enough = addBill(short, 50);
    expect(changeDue(enough)).toBe(15);
    expect(completeParts(enough)).toEqual([
      { method: 'cash', amount: 185, tendered: 200, verified: true },
    ]);
  });

  it('después de "Exacto" o de escribirla, un billete empieza de cero', () => {
    const exact = setTendered(startPayment(185), 185);
    expect(changeDue(exact)).toBe(0);
    expect(addBill(exact, 200).tendered).toBe(200);
  });

  it('el cambio es exacto con centavos', () => {
    expect(changeDue(addBill(startPayment(20.1), 50))).toBe(29.9);
  });

  it('tarjeta y transferencia esperan a que alguien confirme', () => {
    const card = chooseMethod(startPayment(80), 'card');
    expect(completeParts(card)).toBeNull();
    expect(completeParts(confirm(card, 'done'))).toEqual([
      { method: 'card', amount: 80, tendered: null, verified: true },
    ]);

    const later = confirm(chooseMethod(card, 'transfer'), 'later');
    expect(completeParts(later)?.at(0)?.verified).toBe(false);
  });

  it('cambiar de método olvida lo que ya se había confirmado', () => {
    const card = confirm(chooseMethod(startPayment(80), 'card'), 'done');
    expect(chooseMethod(card, 'transfer').confirmation).toBeNull();
  });

  it('se divide entre varias formas de pago', () => {
    const half = setAmount(split(startPayment(150)), 100);
    const card = confirm(chooseMethod(half, 'card'), 'done');
    expect(currentAmount(card)).toBe(100);
    expect(completeParts(card)).toBeNull();

    const rest = addBill(addPart(card), 100);
    expect(remaining(rest)).toBe(50);
    const parts = completeParts(rest);
    expect(parts?.map((part) => [part.method, part.amount])).toEqual([
      ['card', 100],
      ['cash', 50],
    ]);
    expect(totalChange(parts ?? [])).toBe(50);
  });

  it('una parte nunca cubre más de lo que falta', () => {
    expect(currentAmount(setAmount(split(startPayment(60)), 100))).toBe(60);
  });

  it('se puede quitar una parte ya agregada', () => {
    const draft = addPart(addBill(setAmount(split(startPayment(150)), 50), 50));
    expect(remaining(draft)).toBe(100);
    expect(remaining(removePart(draft, 0))).toBe(150);
  });
});
