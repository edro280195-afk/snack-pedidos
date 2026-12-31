import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  ClockRange,
  describeOpenings,
  Icon,
  localDate,
  Opening,
  openingText,
  weekdayName,
} from 'shared';
import { OrderApi } from '../order/order-api';

const MINUTE_MS = 60_000;

/** Las horas son las del reloj de la tienda, aunque el celular esté en otra ciudad. */
export interface StoreHoursData {
  readonly timezone: string;
  readonly upcoming: readonly Opening[];
  /** Siete días desde hoy, ya con los especiales. */
  readonly days: readonly { readonly date: string; readonly ranges: readonly ClockRange[] }[];
}

/** Hasta qué hora está abierto, y la semana si la quiere ver. Si la tienda no puso su horario, no se muestra nada. */
@Component({
  selector: 'app-store-hours',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host(:empty) {
      display: none;
    }

    summary {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 64px;
      padding: 8px 20px;
      border-radius: var(--radius-l);
      font-size: 18px;
      font-weight: 700;
      line-height: 1.25;
      text-align: left;
      list-style: none;
      cursor: pointer;
    }

    summary::-webkit-details-marker {
      display: none;
    }

    summary span {
      flex: 1;
    }

    .open {
      transition: transform var(--motion);
      transform: rotate(90deg);
    }

    [open] .open {
      transform: rotate(-90deg);
    }

    dl {
      display: grid;
      gap: 10px;
      margin: 14px 0 0;
      padding: 18px 20px;
      border-radius: var(--radius-l);
      background: var(--blanco);
    }

    dl div {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      text-align: left;
    }

    dd {
      margin: 0;
      text-align: right;
    }

    .today {
      font-weight: 700;
    }
  `,
  template: `
    @if (view(); as view) {
      <details>
        <summary class="key">
          <al-icon name="clock" [size]="26" />
          <span>{{ heading() ?? view.now ?? 'Horario' }}</span>
          <al-icon class="open" name="next" [size]="20" />
        </summary>
        <dl>
          @for (day of view.days; track day.date) {
            <div [class.today]="day.isToday">
              <dt>{{ day.name }}</dt>
              <dd>{{ day.hours }}</dd>
            </div>
          }
        </dl>
      </details>
    }
  `,
})
export class StoreHours {
  readonly business = input.required<string>();

  /** Para cuando ya se dice en otra parte si está abierta. */
  readonly heading = input<string>();

  private readonly api = inject(OrderApi);
  private readonly hours = signal<StoreHoursData | null>(null);
  private readonly time = signal(Date.now());
  protected readonly view = computed(() => {
    const hours = this.hours();
    if (hours === null) {
      return null;
    }

    const today = localDate(new Date(this.time()).toISOString(), hours.timezone);
    return {
      now: openingText(hours.upcoming, hours.timezone, this.time()),
      days: hours.days.map(({ date, ranges }) => ({
        date,
        isToday: date === today,
        name: date === today ? 'Hoy' : weekdayName(date),
        hours: describeOpenings(ranges),
      })),
    };
  });

  constructor() {
    effect((onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      this.hours.set(null);
      // Es un dato de más: si no llega, la página del pedido sigue igual de útil.
      this.api.readHours(this.business()).then(
        (hours) => {
          if (current) {
            this.hours.set(hours);
          }
        },
        () => undefined,
      );
    });

    const timer = setInterval(() => {
      this.time.set(Date.now());
    }, MINUTE_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
    });
  }
}
