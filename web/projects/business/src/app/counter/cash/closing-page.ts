import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  CashCountLine,
  cleanText,
  dayLabel,
  DayTotals,
  expectedForDay,
  formatMoney,
  Icon,
  sameTotals,
  subtractMoney,
} from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { NumberPad } from '../../ui/number-pad';
import { ProblemNote } from '../../ui/problem-note';
import { ConfirmPerson } from '../../session/confirm-person';
import { needsAttention } from '../orders/open-orders';
import { TransferReview } from '../orders/transfer-review';
import { ReasonPicker } from '../../ui/reason-picker';
import { DIFFERENCE_REASONS } from '../../shop/reasons';
import { CashCount, countLines, countTotal } from './cash-count';
import { CashCounter } from './cash-counter';
import { compareClosed, compareTotals } from './closing-draft';
import { findPendingTransfers } from './pending-transfers';

type Step = 'person' | 'cash' | 'card' | 'transfer' | 'result' | 'leave';

const STEPS: readonly Step[] = ['cash', 'card', 'transfer', 'result', 'leave'];

const SILENT_MS = 2 * 60_000;

/** El corte, paso a paso. Primero se cuenta y solo después se ve si cuadra. */
@Component({
  selector: 'app-closing-page',
  imports: [
    CashCounter,
    ConfirmPerson,
    Icon,
    NumberPad,
    ProblemNote,
    ReasonPicker,
    RouterLink,
    TransferReview,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './closing-page.css',
  templateUrl: './closing-page.html',
})
export class ClosingPage {
  private readonly router = inject(Router);
  protected readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly label = dayLabel;
  protected readonly reasons = DIFFERENCE_REASONS;

  /** El día que cerró esta pantalla, para enseñar su resumen. */
  private readonly closedId = signal<string | null>(null);
  protected readonly summary = computed(() => {
    const last = this.shop.state()?.lastDay ?? null;
    return last?.id === this.closedId() ? last : null;
  });
  protected readonly summaryResults = computed(() => {
    const totals = this.summary()?.totals;
    return totals ? compareClosed(totals) : [];
  });

  protected readonly step = signal<Step>('person');
  protected readonly progress = computed(() => STEPS.indexOf(this.step()) + 1);
  protected readonly steps = STEPS;
  protected readonly stepCount = STEPS.length;

  /** Un dedazo se corrige regresando. Después de ver el resultado ya no: para eso está "Contar otra vez". */
  protected readonly previous = computed(() => {
    const step = this.step();
    return step === 'result' ? null : (STEPS[STEPS.indexOf(step) - 1] ?? null);
  });

  /** Lo que impide cerrar. Se revisa todo el tiempo: otro mostrador puede seguir vendiendo. */
  protected readonly waitingOrders = computed(
    () => this.shop.state()?.orders.filter(needsAttention).length ?? 0,
  );
  protected readonly transfers = computed(() =>
    findPendingTransfers(this.shop.state()?.orders ?? []),
  );
  protected readonly blocked = computed(
    () => this.waitingOrders() > 0 || this.transfers().length > 0,
  );

  /** Sin internet no se sabe qué vendieron los demás: el corte saldría incompleto. */
  protected readonly waitsForInternet = computed(
    () => !this.shop.online() && this.shop.otherCounters().length > 0,
  );
  protected readonly otherNames = computed(() =>
    this.shop
      .otherCounters()
      .map((counter) => counter.name)
      .join(', '),
  );

  /** Mostradores que trabajaron hoy y llevan rato sin dar señal: pueden tener ventas que aquí no se ven. */
  protected readonly silent = computed(() => {
    const openedAt = Date.parse(this.shop.state()?.day?.openedAt ?? '');
    return this.shop
      .otherCounters()
      .filter(
        ({ seenAt }) =>
          Date.parse(seenAt) > openedAt && this.shop.time() - Date.parse(seenAt) > SILENT_MS,
      )
      .map((counter) => counter.name)
      .join(', ');
  });

  protected readonly count = signal<CashCount>({});
  protected readonly countedCash = computed(() => countTotal(this.count()));
  protected readonly attempt = signal<1 | 2>(1);
  private readonly firstCount = signal<readonly CashCountLine[]>([]);
  protected readonly countedCard = signal<number | null>(null);
  protected readonly countedTransfer = signal<number | null>(null);
  protected readonly correctingCard = signal(false);
  protected readonly correctingTransfer = signal(false);

  private readonly expected = computed((): DayTotals => {
    const state = this.shop.state();
    return state ? expectedForDay(state) : { cash: 0, card: 0, transfer: 0 };
  });
  private readonly counted = computed((): DayTotals => ({
    cash: this.countedCash(),
    card: this.countedCard() ?? 0,
    transfer: this.countedTransfer() ?? 0,
  }));
  /** Quedan en negativo si hoy se devolvió lo que se cobró otro día. */
  protected readonly byCard = computed(() => this.expected().card);
  protected readonly byTransfer = computed(() => this.expected().transfer);
  protected readonly matches = computed(() => sameTotals(this.expected(), this.counted()));
  protected readonly results = computed(() => compareTotals(this.expected(), this.counted()));
  protected readonly reason = signal('');

  protected readonly left = signal<number | null>(null);
  protected readonly taken = computed(() => subtractMoney(this.countedCash(), this.left() ?? 0));

  constructor() {
    // Sin día abierto no hay qué cortar: lo cerró otro mostrador o se entró por la dirección.
    effect(() => {
      const state = this.shop.state();
      if (state?.day === null && this.closedId() === null) {
        void this.router.navigateByUrl('/mostrador');
      }
    });
  }

  protected finishCash(): void {
    if (this.attempt() === 1) {
      this.firstCount.set(countLines(this.count(), 1));
    }

    this.step.set('card');
  }

  protected finishCard(amount: number): void {
    this.countedCard.set(amount);
    this.step.set('transfer');
  }

  protected finishTransfer(amount: number): void {
    this.countedTransfer.set(amount);
    this.step.set('result');
  }

  /** Una sola vez, y desde cero: si se ven los números de antes, se repite el mismo error. */
  protected recount(): void {
    this.attempt.set(2);
    this.count.set({});
    this.correctingCard.set(true);
    this.correctingTransfer.set(true);
    this.reason.set('');
    this.step.set('cash');
  }

  protected finishResult(): void {
    const opening = this.shop.state()?.day?.openingCash ?? 0;
    this.left.set(Math.min(opening, this.countedCash()));
    this.step.set('leave');
  }

  protected async close(): Promise<void> {
    const day = this.shop.state()?.day;
    if (!day) {
      return;
    }

    const counts =
      this.attempt() === 2
        ? [...this.firstCount(), ...countLines(this.count(), 2)]
        : countLines(this.count(), 1);
    this.closedId.set(day.id);
    const closed = await this.action.run(async () => {
      await this.shop.send({
        type: 'day.close',
        payload: {
          salesDayId: day.id,
          countedCash: this.countedCash(),
          countedCard: this.countedCard() ?? 0,
          countedTransfer: this.countedTransfer() ?? 0,
          leftForNext: this.left() ?? 0,
          differenceReason: this.matches() ? null : cleanText(this.reason()),
          counts,
          offline: this.shop.unconfirmed(),
        },
      });
    });
    if (!closed) {
      this.closedId.set(null);
    }
  }
}
