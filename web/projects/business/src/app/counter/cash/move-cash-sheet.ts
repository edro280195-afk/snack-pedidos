import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { cleanText, formatMoney, hasCashFor, isPositiveAmount, REJECTIONS, Sheet } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { NumberPad } from '../../ui/number-pad';
import { ProblemNote } from '../../ui/problem-note';
import { ConfirmPerson } from '../../session/confirm-person';
import { ReasonPicker } from '../../ui/reason-picker';
import { MONEY_IN_REASONS, MONEY_OUT_REASONS } from '../../shop/reasons';

/** Sacar o meter dinero de la caja. Para sacarlo se confirma quién es. */
@Component({
  selector: 'app-move-cash-sheet',
  imports: [ConfirmPerson, NumberPad, ProblemNote, ReasonPicker, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .body {
      display: grid;
      grid-template-columns: 340px 1fr;
      gap: 28px;
      align-items: start;
    }

    .side {
      display: grid;
      gap: 20px;
    }

    .button-primary {
      width: 100%;
      min-height: 72px;
    }

    .summary {
      margin-bottom: 18px;
      font-size: 21px;
      text-align: center;
    }

    @media (max-width: 799px) {
      .body {
        grid-template-columns: 1fr;
        justify-items: center;
      }

      .side {
        width: 100%;
      }
    }
  `,
  template: `
    <al-sheet
      [wide]="!confirming()"
      [heading]="kind() === 'out' ? 'Sacar dinero' : 'Meter dinero'"
      (closed)="close()"
    >
      @if (confirming()) {
        <p class="summary">
          Sacas <strong>{{ money(amount() ?? 0) }}</strong>: {{ reason() }}
        </p>
        <app-confirm-person [saving]="action.busy()" (confirmed)="save()" />
        <app-problem-note [message]="action.problem()" />
      } @else {
        <div class="body">
          <app-number-pad label="Cantidad" [(amount)]="amount" />
          <div class="side">
            <app-reason-picker
              question="¿Para qué?"
              [reasons]="kind() === 'out' ? outReasons : inReasons"
              [(reason)]="reason"
            />
            <app-problem-note [message]="action.problem()" />
            <button
              type="button"
              class="button button-primary"
              [disabled]="action.busy() || !ready()"
              (click)="next()"
            >
              {{ kind() === 'out' ? 'Sacar' : 'Meter' }} {{ money(amount() ?? 0) }}
            </button>
          </div>
        </div>
      }
    </al-sheet>
  `,
})
export class MoveCashSheet {
  readonly kind = input.required<'in' | 'out'>();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly outReasons = MONEY_OUT_REASONS;
  protected readonly inReasons = MONEY_IN_REASONS;

  protected readonly amount = signal<number | null>(null);
  protected readonly reason = signal('');
  protected readonly confirming = signal(false);
  protected readonly ready = computed(
    () => isPositiveAmount(this.amount() ?? 0) && this.reason().trim() !== '',
  );

  protected close(): void {
    if (!this.action.busy()) {
      this.closed.emit();
    }
  }

  protected async next(): Promise<void> {
    if (this.kind() === 'out') {
      // También sin internet, con lo que sabe la tableta, y antes de pedir el PIN.
      const state = this.shop.state();
      if (state !== null && !hasCashFor(state, this.amount() ?? 0)) {
        this.action.problem.set(REJECTIONS.not_enough_cash);
        return;
      }

      this.action.problem.set(null);
      this.confirming.set(true);
    } else {
      await this.save();
    }
  }

  protected async save(): Promise<void> {
    const amount = this.amount() ?? 0;
    const kind = this.kind();
    const saved = await this.action.run(async () => {
      await this.shop.send({
        type: 'cash.move',
        payload: {
          movementId: crypto.randomUUID(),
          kind,
          reason: cleanText(this.reason()) ?? '',
          amount,
          offline: this.shop.unconfirmed(),
        },
      });
    });
    if (saved) {
      this.notices.show(
        kind === 'out' ? `Sacaste ${formatMoney(amount)}` : `Metiste ${formatMoney(amount)}`,
      );
      this.closed.emit();
    }
  }
}
