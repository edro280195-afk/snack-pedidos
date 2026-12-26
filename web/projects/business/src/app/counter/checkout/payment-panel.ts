import { ChangeDetectionStrategy, Component, computed, model, signal } from '@angular/core';
import { formatMoney, Icon } from 'shared';
import { NumberPad } from '../../ui/number-pad';
import { Sheet } from '../../ui/sheet';
import { methodName, METHODS } from '../method-names';
import {
  addBill,
  addPart,
  BILLS,
  changeDue,
  chooseMethod,
  currentAmount,
  currentPart,
  PaymentDraft,
  remaining,
  removePart,
  setAmount,
  setTendered,
  split,
  stopSplitting,
} from './payment-draft';

/** Cómo paga y con cuánto. Sirve igual para un pedido nuevo que para lo que quedó debiendo. */
@Component({
  selector: 'app-payment-panel',
  imports: [Icon, NumberPad, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './payment-panel.css',
  templateUrl: './payment-panel.html',
})
export class PaymentPanel {
  readonly draft = model.required<PaymentDraft>();

  protected readonly methods = METHODS;
  protected readonly bills = BILLS;
  protected readonly money = formatMoney;
  protected readonly nameOf = methodName;

  protected readonly left = computed(() => remaining(this.draft()));
  protected readonly amount = computed(() => currentAmount(this.draft()));
  protected readonly toGiveBack = computed(() => changeDue(this.draft()));

  /** Al dividir, este pago ya está listo pero todavía falta otro. */
  protected readonly canAdd = computed(() => {
    const part = currentPart(this.draft());
    return part !== null && part.amount < this.left();
  });

  /** Qué se está escribiendo en el teclado. */
  protected readonly typing = signal<'tendered' | 'amount' | null>(null);
  protected readonly typed = signal<number | null>(null);

  protected readonly chooseMethod = chooseMethod;
  protected readonly addBill = addBill;
  protected readonly addPart = addPart;
  protected readonly removePart = removePart;
  protected readonly setTendered = setTendered;
  protected readonly split = split;
  protected readonly stopSplitting = stopSplitting;

  /** Siempre sobre lo último: dos toques muy rápidos son dos billetes. */
  protected change<Value extends readonly unknown[]>(
    step: (draft: PaymentDraft, ...value: Value) => PaymentDraft,
    ...value: Value
  ): void {
    this.draft.update((draft) => step(draft, ...value));
  }

  protected confirm(confirmation: PaymentDraft['confirmation']): void {
    this.draft.update((draft) => ({ ...draft, confirmation }));
  }

  protected write(what: 'tendered' | 'amount'): void {
    this.typed.set(null);
    this.typing.set(what);
  }

  protected finishTyping(): void {
    const typed = this.typed();
    const update = this.typing() === 'amount' ? setAmount : setTendered;
    if (typed !== null && typed > 0) {
      this.draft.update((draft) => update(draft, typed));
    }

    this.typing.set(null);
  }
}
