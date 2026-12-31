import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { PagePickup } from '../order/order-page.types';

/** Lo que tiene la tienda para contestar. Con eso se llena el círculo. */
const PATIENCE_MS = 5 * 60_000;

/** El radio hace que su vuelta mida 100: lo que falta se dibuja en porcentaje. */
const RADIUS = 15.915;

/** Lo que va pasando con lo que se ordenó: cuánto falta para que contesten, o qué contestaron. */
@Component({
  selector: 'app-pickup-answer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .ring {
      position: relative;
      display: grid;
      place-items: center;
      width: 172px;
      margin: 22px auto 4px;
    }

    svg {
      display: block;
      width: 100%;
      transform: rotate(-90deg);
    }

    circle {
      fill: var(--blanco);
      stroke: rgb(22 33 61 / 14%);
      stroke-width: 3;
    }

    .left {
      fill: none;
      stroke: var(--azul);
      stroke-linecap: round;
      transition: stroke-dashoffset 1s linear;
    }

    .time {
      position: absolute;
      display: grid;
      justify-items: center;
      font: 400 44px/1 var(--font-display);
      font-variant-numeric: tabular-nums;
    }

    small {
      margin-bottom: 4px;
      font: 600 16px/1 var(--font-text);
    }

    h1 {
      margin-top: 14px;
      font-size: clamp(34px, 10vw, 52px);
      line-height: 1.02;
      text-wrap: balance;
    }

    .hint {
      margin-top: 12px;
      font-size: 20px;
      font-weight: 600;
      line-height: 1.35;
      text-wrap: balance;
    }

    @media (prefers-reduced-motion: reduce) {
      .left {
        transition: none;
      }
    }
  `,
  template: `
    @if (pickup().status === 'pending') {
      <div class="ring" aria-hidden="true">
        <svg viewBox="0 0 36 36">
          <circle cx="18" cy="18" [attr.r]="radius" />
          <circle
            class="left"
            cx="18"
            cy="18"
            pathLength="100"
            stroke-dasharray="100"
            [attr.r]="radius"
            [attr.stroke-dashoffset]="100 - share()"
          />
        </svg>
        <p class="time"><small>Contestan en</small> {{ clock() }}</p>
      </div>
    }
    <div aria-live="polite">
      <h1>{{ headline() }}</h1>
      <p class="hint">{{ hint() }}</p>
    </div>
  `,
})
export class PickupAnswer {
  readonly pickup = input.required<PagePickup>();
  readonly storeName = input.required<string>();

  /** Lo que se adelanta o se atrasa el reloj de este celular. */
  readonly clockOffset = input.required<number>();

  /** Se acabó el tiempo: hay que preguntar en qué quedó. */
  readonly timedOut = output();

  private readonly now = signal(Date.now());
  private readonly left = computed(() =>
    Math.max(0, Date.parse(this.pickup().expiresAt) - this.now() - this.clockOffset()),
  );
  protected readonly radius = RADIUS;
  protected readonly share = computed(() => Math.min(100, (this.left() / PATIENCE_MS) * 100));
  protected readonly clock = computed(() => {
    const seconds = Math.ceil(this.left() / 1000);
    return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
  });

  protected readonly headline = computed(() => {
    switch (this.pickup().status) {
      case 'rejected':
        return 'No pudieron tomar tu pedido';
      case 'expired':
        return 'No contestaron tu pedido';
      case 'cancelled':
        return 'Cancelaste tu pedido';
      default:
        return 'Esperando que lo acepten';
    }
  });
  protected readonly hint = computed(() => {
    const { status, rejectReason } = this.pickup();
    switch (status) {
      case 'rejected':
        return `${rejectReason ?? 'Ahorita no pueden'}. No se te cobró nada.`;
      case 'expired':
        return 'Se canceló solo y no se te cobró nada.';
      case 'cancelled':
        return 'No se te cobró nada.';
      default:
        return `Contesta si te marcan: ${this.storeName()} puede llamarte para confirmar. Si nadie contesta aquí, se cancela solo.`;
    }
  });

  constructor() {
    const waits = computed(() => this.pickup().status === 'pending');
    effect((onCleanup) => {
      if (!waits()) {
        return;
      }

      const timer = setInterval(() => {
        const before = this.left();
        this.now.set(Date.now());
        if (before > 0 && this.left() === 0) {
          this.timedOut.emit();
        }
      }, 1_000);
      onCleanup(() => {
        clearInterval(timer);
      });
    });
  }
}
