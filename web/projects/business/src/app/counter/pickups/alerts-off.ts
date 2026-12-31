import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Icon } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { OrderAlerts } from './order-alerts';

const STORED_AS = 'avisos-despues';

/** Dice que con la pantalla apagada no se van a enterar, y lo arregla con un toque. */
@Component({
  selector: 'app-alerts-off',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      flex: none;
    }

    .strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 10px 16px;
      background: var(--elote);
      color: var(--tinta);
    }

    p {
      flex: 1 1 260px;
      margin: 0;
      font-weight: 700;
      line-height: 1.25;
    }

    .button {
      min-height: 48px;
    }

    @media (max-width: 599px) {
      .strip > al-icon {
        display: none;
      }

      .button {
        flex: 1 1 auto;
      }
    }
  `,
  template: `
    @if (isShown()) {
      <div class="strip" role="status">
        <al-icon name="warning" [size]="26" />
        <p>Con la pantalla apagada no te vamos a avisar de los pedidos de la app.</p>
        <button type="button" class="button" (click)="allow()">Activar avisos</button>
        <button type="button" class="button" (click)="wait()">Ahora no</button>
      </div>
    }
  `,
})
export class AlertsOff {
  private readonly alerts = inject(OrderAlerts, { optional: true });
  private readonly shop = inject(ShopStore);
  private readonly day = computed(() => this.shop.state()?.day?.id ?? null);

  /** El día de venta en que dijeron "Ahora no". Al siguiente se vuelve a decir. */
  private readonly later = signal(localStorage.getItem(STORED_AS));
  protected readonly isShown = computed(
    () => this.alerts?.blocked() === true && this.day() !== null && this.later() !== this.day(),
  );

  protected allow(): void {
    void this.alerts?.allow();
  }

  protected wait(): void {
    const day = this.day();
    if (day !== null) {
      localStorage.setItem(STORED_AS, day);
      this.later.set(day);
    }
  }
}
