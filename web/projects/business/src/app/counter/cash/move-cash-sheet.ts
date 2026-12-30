import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  cleanText,
  formatMoney,
  hasCashFor,
  isPositiveAmount,
  REJECTIONS,
  Sheet,
  ShopSupplier,
} from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { NumberPad } from '../../ui/number-pad';
import { ProblemNote } from '../../ui/problem-note';
import { ConfirmPerson } from '../../session/confirm-person';
import { ReasonPicker } from '../../ui/reason-picker';
import {
  BUY_SUPPLIES,
  GO_SHOPPING,
  MONEY_IN_REASONS,
  MONEY_OUT_REASONS,
  PAY_SUPPLIER,
} from '../../shop/reasons';

/** Qué falta después de sacarlo: anotar qué llegó ahora mismo, más tarde, o nada porque solo fue un pago. */
type Plan = 'now' | 'later' | 'payment';

/**
 * Sacar o meter dinero de la caja. Si es para comprar, pregunta a quién y qué llegó, para que los insumos y el proveedor
 * queden al día. Para sacarlo se confirma quién es.
 */
@Component({
  selector: 'app-move-cash-sheet',
  imports: [ConfirmPerson, NumberPad, ProblemNote, ReasonPicker, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../../supplies/chips.css', '../../ui/choices.css'],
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

    .summary {
      margin-bottom: 18px;
      font-size: 21px;
      text-align: center;
    }

    h3 {
      margin-bottom: 12px;
      font: 700 19px/1.3 var(--font-text);
    }

    .chips + h3 {
      margin-top: 26px;
    }

    .back {
      margin-top: 18px;
    }

    .centered {
      display: block;
      margin-inline: auto;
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
      [wide]="step() !== 'confirm'"
      [heading]="kind() === 'out' ? 'Sacar dinero' : 'Meter dinero'"
      (closed)="close()"
    >
      @if (step() === 'confirm') {
        <p class="summary">
          Sacas <strong>{{ money(amount() ?? 0) }}</strong>: {{ story() }}
        </p>
        <app-confirm-person [saving]="action.busy()" (confirmed)="save()" />
        <app-problem-note [message]="action.problem()" />
        <button
          type="button"
          class="button back centered"
          [disabled]="action.busy()"
          (click)="step.set(asksWho() ? 'who' : 'amount')"
        >
          Regresar
        </button>
      } @else if (step() === 'who') {
        @if (suppliers().length > 0) {
          <h3 id="who">{{ goesShopping() ? '¿A dónde van?' : '¿A quién?' }}</h3>
          <div class="chips" role="group" aria-labelledby="who">
            @for (option of suppliers(); track option.id) {
              <button
                type="button"
                class="key"
                [attr.aria-pressed]="supplier()?.id === option.id"
                (click)="supplier.set(option)"
              >
                {{ option.name }}
              </button>
            }
            <button
              type="button"
              class="key"
              [attr.aria-pressed]="supplier() === null"
              (click)="supplier.set(null)"
            >
              Otro
            </button>
          </div>
        }
        @if (goesShopping()) {
          <div class="sheet-foot">
            <button type="button" class="button" (click)="step.set('amount')">Regresar</button>
            <button
              type="button"
              class="button button-primary"
              [disabled]="!knowsWho()"
              (click)="choose('later')"
            >
              Sacar {{ money(amount() ?? 0) }}
            </button>
          </div>
        } @else {
          <h3>¿Llegó algo que contar?</h3>
          <div class="choices across">
            <button
              type="button"
              class="key"
              [disabled]="!knowsWho() || shop.unconfirmed()"
              (click)="choose('now')"
            >
              <strong>Anotar qué llegó</strong>
              {{ shop.unconfirmed() ? 'Necesita internet' : 'Suma tus insumos' }}
            </button>
            <button type="button" class="key" [disabled]="!knowsWho()" (click)="choose('later')">
              <strong>Sí, después lo anoto</strong> Queda pendiente en Caja
            </button>
            <button type="button" class="key" [disabled]="!knowsWho()" (click)="choose('payment')">
              <strong>Solo fue un pago</strong> No llegó nada
            </button>
          </div>
          <button type="button" class="button back" (click)="step.set('amount')">Regresar</button>
        }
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
          </div>
        </div>
        <div class="sheet-foot">
          <button
            type="button"
            class="button button-primary"
            [disabled]="action.busy() || !ready()"
            (click)="next()"
          >
            {{ asksWho() ? 'Seguir con' : kind() === 'out' ? 'Sacar' : 'Meter' }}
            {{ money(amount() ?? 0) }}
          </button>
        </div>
      }
    </al-sheet>
  `,
})
export class MoveCashSheet {
  readonly kind = input.required<'in' | 'out'>();
  readonly closed = output();
  /** Ya salió el dinero de esta compra, y quieren anotar ahora mismo qué llegó. */
  readonly bought = output<string>();

  protected readonly shop = inject(ShopStore);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly outReasons = MONEY_OUT_REASONS;
  protected readonly inReasons = MONEY_IN_REASONS;

  protected readonly amount = signal<number | null>(null);
  protected readonly reason = signal('');
  protected readonly step = signal<'amount' | 'who' | 'confirm'>('amount');

  /** Sin elegir todavía, o nulo si es alguien que no está en la lista. */
  protected readonly supplier = signal<ShopSupplier | null | undefined>(undefined);
  private readonly plan = signal<Plan>('payment');
  protected readonly goesShopping = computed(() => this.reason() === GO_SHOPPING);
  private readonly isBuying = computed(
    () =>
      this.kind() === 'out' &&
      (this.goesShopping() || this.reason() === PAY_SUPPLIER || this.reason() === BUY_SUPPLIES),
  );

  /** Primero las tiendas si van a comprar, y quienes vienen si se les paga aquí. */
  protected readonly suppliers = computed(() => {
    const first = this.goesShopping() ? 'store' : 'visits';
    const suppliers = this.shop.state()?.suppliers ?? [];
    return [
      ...suppliers.filter((supplier) => supplier.kind === first),
      ...suppliers.filter((supplier) => supplier.kind !== first),
    ];
  });

  /** Para ir a comprar y sin proveedores en la lista, ya no queda nada que preguntar. */
  protected readonly asksWho = computed(
    () => this.isBuying() && (!this.goesShopping() || this.suppliers().length > 0),
  );
  protected readonly knowsWho = computed(
    () => this.suppliers().length === 0 || this.supplier() !== undefined,
  );

  /** Lo que queda escrito en la caja y en el corte. */
  private readonly fullReason = computed(() => {
    const supplier = this.isBuying() ? this.supplier() : null;
    if (!supplier) {
      return cleanText(this.reason()) ?? '';
    }

    const place = `${supplier.kind === 'store' ? 'en' : 'a'} ${supplier.name}`;
    return this.reason() === PAY_SUPPLIER
      ? `Pago a ${supplier.name}`
      : this.goesShopping()
        ? `Para comprar ${place}`
        : `Compra ${place}`;
  });
  protected readonly story = computed(() =>
    this.goesShopping()
      ? `${this.fullReason()}. Al regresar anotas qué compraste y cuánto sobró.`
      : this.fullReason(),
  );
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
      if (this.asksWho()) {
        this.step.set('who');
      } else {
        this.choose('later');
      }
    } else {
      await this.save();
    }
  }

  protected choose(plan: Plan): void {
    this.plan.set(plan);
    this.step.set('confirm');
  }

  protected async save(): Promise<void> {
    const amount = this.amount() ?? 0;
    const kind = this.kind();
    const movementId = crypto.randomUUID();
    const needsPurchase = this.isBuying() && this.plan() !== 'payment';
    const saved = await this.action.run(async () => {
      await this.shop.send({
        type: 'cash.move',
        payload: {
          movementId,
          kind,
          reason: this.fullReason(),
          amount,
          supplierId: this.isBuying() ? this.supplier()?.id : undefined,
          needsPurchase: needsPurchase || undefined,
          offline: this.shop.unconfirmed(),
        },
      });
    });
    if (saved) {
      this.notices.show(
        kind === 'out' ? `Sacaste ${formatMoney(amount)}` : `Metiste ${formatMoney(amount)}`,
      );
      this.closed.emit();
      if (needsPurchase && this.plan() === 'now') {
        this.bought.emit(movementId);
      }
    }
  }
}
