import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
} from '@angular/core';
import { formatMoney, Icon, Pickup } from 'shared';
import { Session } from '../../session/session';
import { worksAtCounter } from '../../session/start-path';
import { PickupDesk } from './pickup-desk';
import { PickupSheet } from './pickup-sheet';

const NAMES = new Intl.ListFormat('es-MX');

/**
 * Avisa que alguien ordenó desde la app. Va abajo: si aparece a medio toque, los productos no se
 * mueven de lugar.
 */
@Component({
  selector: 'app-pickup-bar',
  imports: [Icon, PickupSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      flex: none;
    }

    .hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    .bar {
      padding: 8px 16px 14px;
      background: var(--agua);
      animation: arrive 320ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes arrive {
      from {
        transform: translateY(100%);
      }
    }

    button {
      --face: var(--azul);
      --edge: var(--canto-azul);
    }

    button,
    .plain {
      display: flex;
      align-items: center;
      gap: 14px;
      box-sizing: border-box;
      width: 100%;
      min-height: 68px;
      padding: 8px 10px 8px 18px;
      border-radius: var(--radius-l);
      color: var(--blanco);
      text-align: left;
    }

    /* Lo que no se toca es plano. */
    .plain {
      margin: 0;
      padding-right: 18px;
      background: var(--azul);
    }

    .text {
      flex: 1;
      min-width: 0;
      line-height: 1.2;
    }

    b,
    small {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* En celular se acorta el nombre larguísimo, nunca de dónde viene el pedido. */
    b {
      display: -webkit-box;
      font-size: 20px;
      white-space: normal;
      overflow-wrap: anywhere;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }

    small {
      font-size: 17px;
    }

    .clock {
      font: 400 26px/1 var(--font-display);
      font-variant-numeric: tabular-nums;
    }

    .go {
      display: grid;
      place-items: center;
      min-height: 50px;
      padding: 0 18px;
      border-radius: var(--radius-m);
      background: var(--blanco);
      color: var(--tinta);
      font-size: 18px;
      font-weight: 800;
    }

    @media (max-width: 599px) {
      .bar {
        padding: 6px 10px 12px;
      }

      button,
      .plain {
        gap: 10px;
        padding-left: 14px;
      }

      button al-icon {
        display: none;
      }

      .go {
        padding: 0 12px;
      }
    }
  `,
  template: `
    <span class="hidden" role="status">{{ headline() }}</span>
    @if (desk.waiting().at(0); as first) {
      <div class="bar">
        @if (canAnswer()) {
          <button type="button" class="key" (click)="desk.shown.set(first)">
            <al-icon name="phone" [size]="30" />
            <span class="text">
              <b>{{ headline() }}</b>
              <small>{{ detail() }}</small>
            </span>
            <span class="clock" aria-hidden="true">{{ desk.left(first) }}</span>
            <span class="go">Contestar</span>
          </button>
        } @else {
          <p class="plain">
            <al-icon name="phone" [size]="30" />
            <span class="text">
              <b>{{ headline() }}</b>
              <small>{{ detail() }}</small>
            </span>
            <span class="clock" aria-hidden="true">{{ desk.left(first) }}</span>
          </p>
        }
      </div>
    }
    @if (open(); as pickup) {
      <app-pickup-sheet
        [pickup]="pickup"
        [waiting]="desk.isWaiting(pickup)"
        [timeLeft]="desk.left(pickup)"
        (closed)="desk.shown.set(null)"
      />
    }
  `,
})
export class PickupBar {
  private readonly session = inject(Session);
  protected readonly desk = inject(PickupDesk);

  /** Con la tableta en reposo cualquiera la ve: ahí no se dice quién pidió, y para contestar hay que entrar. */
  protected readonly canAnswer = computed(() => worksAtCounter(this.session.me()));
  protected readonly open = computed(() => (this.canAnswer() ? this.desk.shown() : null));
  protected readonly headline = computed(() => {
    const waiting = this.desk.waiting();
    const first = waiting.at(0);
    if (first === undefined) {
      return '';
    }

    if (waiting.length === 1) {
      return this.canAnswer() ? `${nameOf(first)} pidió por la app` : 'Pidieron por la app';
    }

    return `${String(waiting.length)} pedidos por la app`;
  });
  protected readonly detail = computed(() => {
    const [first, ...others] = this.desk.waiting();
    if (!this.canAnswer()) {
      return 'Entra para contestar';
    }

    if (others.length > 0) {
      return NAMES.format(this.desk.waiting().map(nameOf));
    }

    const count = first.items.length;
    return `${count === 1 ? '1 producto' : `${String(count)} productos`}, ${formatMoney(first.total)}`;
  });

  constructor() {
    // Si quien lo abrió se va sin contestar, vuelve a sonar y nadie más ve ese teléfono.
    effect(() => {
      if (!this.canAnswer()) {
        this.desk.shown.set(null);
      }
    });
    effect(() => {
      const asked = this.desk.asked();
      if (asked !== null && this.canAnswer()) {
        this.desk.shown.set(asked);
        this.desk.forgetAsked();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.desk.shown.set(null);
    });
  }
}

const nameOf = (pickup: Pickup): string => pickup.customerName ?? 'Alguien';
