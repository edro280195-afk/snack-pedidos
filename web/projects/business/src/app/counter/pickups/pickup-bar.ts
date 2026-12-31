import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { formatMoney, Icon, Note, Pickup } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { Speaker } from '../../ui/speaker';
import { PickupSheet } from './pickup-sheet';
import { timeLeft, waitingPickups } from './pickups';

/** Tres notas que suben y regresan: no se confunde con los sonidos de Cocina. */
const RING: readonly Note[] = [
  { pitch: 784, at: 0, length: 0.16 },
  { pitch: 1047, at: 0.16, length: 0.16 },
  { pitch: 1319, at: 0.32, length: 0.16 },
  { pitch: 1047, at: 0.48, length: 0.4 },
];
const LOUDNESS = 0.62;

/** Mientras nadie conteste, vuelve a sonar. */
const RING_AGAIN_MS = 20_000;

const NAMES = new Intl.ListFormat('es-MX');

/**
 * Avisa en todo el Mostrador que alguien ordenó desde la app. Va abajo: si aparece a medio toque, los productos no se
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

      display: flex;
      align-items: center;
      gap: 14px;
      width: 100%;
      min-height: 68px;
      padding: 8px 10px 8px 18px;
      border-radius: var(--radius-l);
      color: var(--blanco);
      text-align: left;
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

      button {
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
    @if (waiting().at(0); as first) {
      <div class="bar">
        <button type="button" class="key" (click)="shown.set(first)">
          <al-icon name="phone" [size]="30" />
          <span class="text">
            <b>{{ headline() }}</b>
            <small>{{ detail() }}</small>
          </span>
          <span class="clock" aria-hidden="true">{{ left(first) }}</span>
          <span class="go">Contestar</span>
        </button>
      </div>
    }
    @if (shown(); as pickup) {
      <app-pickup-sheet
        [pickup]="pickup"
        [waiting]="isWaiting(pickup)"
        [timeLeft]="left(pickup)"
        (closed)="shown.set(null)"
      />
    }
  `,
})
export class PickupBar {
  private readonly shop = inject(ShopStore);
  private readonly speaker = inject(Speaker);
  private readonly now = signal(Date.parse(this.shop.now()));
  private readonly all = computed(() => this.shop.state()?.pickups ?? []);

  protected readonly waiting = computed(() => waitingPickups(this.all(), this.now()));
  protected readonly shown = signal<Pickup | null>(null);

  protected readonly headline = computed(() => {
    const waiting = this.waiting();
    const first = waiting.at(0);
    if (first === undefined) {
      return '';
    }

    return waiting.length === 1
      ? `${nameOf(first)} pidió por la app`
      : `${String(waiting.length)} pedidos por la app`;
  });
  protected readonly detail = computed(() => {
    const [first, ...others] = this.waiting();
    if (others.length > 0) {
      return NAMES.format(this.waiting().map(nameOf));
    }

    const count = first.items.length;
    return `${count === 1 ? '1 producto' : `${String(count)} productos`}, ${formatMoney(first.total)}`;
  });
  private readonly ids = computed(() =>
    this.waiting()
      .map((pickup) => pickup.id)
      .join(),
  );

  constructor() {
    inject(DestroyRef).onDestroy(this.speaker.prepare());

    // El reloj solo corre mientras hay algo que contestar.
    const counts = computed(() => this.all().length > 0);
    effect((onCleanup) => {
      if (!counts()) {
        return;
      }

      const update = (): void => {
        this.now.set(Date.parse(this.shop.now()));
      };
      update();
      const timer = setInterval(update, 1_000);
      onCleanup(() => {
        clearInterval(timer);
      });
    });

    let heard = new Set<string>();
    effect((onCleanup) => {
      if (this.ids() === '') {
        heard = new Set();
        return;
      }

      const ids = untracked(this.waiting).map((pickup) => pickup.id);
      if (ids.some((id) => !heard.has(id))) {
        this.ring();
      }

      heard = new Set(ids);
      const timer = setInterval(() => {
        this.ring();
      }, RING_AGAIN_MS);
      onCleanup(() => {
        clearInterval(timer);
      });
    });
  }

  protected isWaiting(pickup: Pickup): boolean {
    return this.waiting().some((one) => one.id === pickup.id);
  }

  protected left(pickup: Pickup): string {
    return timeLeft(pickup, this.now());
  }

  /** Con el pedido ya abierto en pantalla no hace falta insistir. */
  private ring(): void {
    if (untracked(this.shown) === null) {
      this.speaker.play(RING, LOUDNESS);
    }
  }
}

const nameOf = (pickup: Pickup): string => pickup.customerName ?? 'Alguien';
