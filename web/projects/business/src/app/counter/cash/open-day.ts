import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CashCountLine, formatMoney } from 'shared';
import { Session } from '../../session/session';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { ProblemNote } from '../../ui/problem-note';
import { CashCount, countLines, countTotal } from './cash-count';
import { CashCounter } from './cash-counter';

/** El día empieza aquí, con la caja chica. Queda guardado quién la puso. */
@Component({
  selector: 'app-open-day',
  imports: [CashCounter, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      place-items: center;
      min-height: 100%;
      padding: 24px 16px;
      background: var(--fondo-piso);
    }

    section {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 20px;
      width: 100%;
      max-width: 560px;
      padding: 28px;
      border-radius: var(--radius-l);
      background: var(--blanco);
    }

    .counting {
      max-width: 1080px;
    }

    h1 {
      font-size: 38px;
    }

    .soft {
      color: var(--gris);
    }

    .button {
      min-height: 72px;
      font-size: 21px;
    }

    .foot {
      position: sticky;
      bottom: -24px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px 24px;
      margin-bottom: -28px;
      padding: 12px 0 28px;
      background: var(--blanco);
    }

    .foot .button {
      flex: 1 1 260px;
    }

    .total {
      font: 400 44px/1.1 var(--font-display);
    }

    @media (max-width: 599px) {
      section {
        padding: 20px 16px;
      }

      h1 {
        font-size: 31px;
      }

      .foot {
        margin-bottom: -20px;
        padding-bottom: 20px;
      }

      .foot .button {
        flex: 1 1 150px;
        min-height: 62px;
      }

      .total {
        font-size: 30px;
      }
    }
  `,
  template: `
    @if (isPaused()) {
      <section>
        <h1>El plan está en pausa</h1>
        <p>No se puede abrir caja. El dueño lo resuelve en Administración, en Ajustes.</p>
      </section>
    } @else if (!shop.can('run_sales_day')) {
      <section>
        <h1>Falta abrir caja</h1>
        <p>Pídelo a {{ shop.whoCan('run_sales_day') }}.</p>
        <button type="button" class="button button-primary" (click)="changePerson()">
          Cambiar persona
        </button>
        <app-problem-note [message]="action.problem()" />
      </section>
    } @else if (left() > 0 && !counting()) {
      <section>
        <h1>¿Con cuánto abres?</h1>
        <p>
          Dejaste <strong>{{ money(left()) }}</strong> en caja. ¿Está completo?
        </p>
        <app-problem-note [message]="action.problem()" />
        <button
          type="button"
          class="button button-primary"
          [disabled]="action.busy()"
          (click)="open(left())"
        >
          Sí, abrir con {{ money(left()) }}
        </button>
        <button type="button" class="button" [disabled]="action.busy()" (click)="recount()">
          Contar
        </button>
      </section>
    } @else {
      <section class="counting">
        <h1>¿Con cuánto abres?</h1>
        <p class="soft">Cuenta el dinero para dar cambio.</p>
        <app-cash-counter [(count)]="count" />
        <div class="foot">
          <p class="total" role="status">{{ money(total()) }}</p>
          <app-problem-note [message]="action.problem()" />
          <button
            type="button"
            class="button button-primary"
            [disabled]="action.busy()"
            (click)="open(total(), lines())"
          >
            {{ total() > 0 ? 'Abrir caja' : 'Abrir caja sin dinero' }}
          </button>
        </div>
      </section>
    }
  `,
})
export class OpenDay {
  private readonly session = inject(Session);
  protected readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly money = formatMoney;

  /** Sin internet no se sabe si ya pagó: se abre y la API lo respeta. */
  protected readonly isPaused = computed(
    () => this.shop.state()?.business.planStatus === 'suspended' && !this.shop.unconfirmed(),
  );
  protected readonly left = computed(() => this.shop.state()?.lastDay?.leftForNext ?? 0);
  protected readonly counting = signal(false);
  protected readonly count = signal<CashCount>({});
  protected readonly total = computed(() => countTotal(this.count()));
  protected readonly lines = computed(() => countLines(this.count(), 1));

  protected recount(): void {
    this.action.problem.set(null);
    this.counting.set(true);
  }

  protected async open(openingCash: number, counts?: readonly CashCountLine[]): Promise<void> {
    await this.action.run(async () => {
      await this.shop.send({
        type: 'day.open',
        payload: {
          salesDayId: crypto.randomUUID(),
          openingCash,
          ...(counts && { counts }),
          offline: this.shop.unconfirmed(),
        },
      });
    });
  }

  protected async changePerson(): Promise<void> {
    await this.action.run(() => this.session.signOut());
  }
}
