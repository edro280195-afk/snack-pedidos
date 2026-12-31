import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatMoney } from 'shared';
import { distanceText } from './distance';
import { ListedStore } from './store-status';

/** Lo que ayuda a decidir: si está abierta, qué tan lejos queda y desde cuánto. */
@Component({
  selector: 'app-store-facts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      line-height: 1.35;
    }

    .status {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
      text-wrap: balance;
    }

    /* Verde y lleno si hay alguien; hueco si no. */
    .status::before {
      flex: none;
      width: 11px;
      height: 11px;
      border: 2px solid var(--gris);
      border-radius: 50%;
      content: '';
    }

    .open::before {
      border-color: var(--canto-limon);
      background: var(--limon);
    }

    .app {
      color: var(--azul);
      font-weight: 700;
    }

    .more {
      display: flex;
      flex-wrap: wrap;
      gap: 0 14px;
      color: var(--gris);
    }
  `,
  template: `
    <p class="status" [class.open]="listed().status.open">{{ listed().status.text }}</p>
    @if (listed().store.takesOrders && listed().status.open) {
      <p class="app">Pide y recoge</p>
    }
    @if (far() !== null || from() !== null) {
      <p class="more">
        @if (far(); as text) {
          <span>{{ text }}</span>
        }
        @if (from(); as text) {
          <span>{{ text }}</span>
        }
      </p>
    }
  `,
})
export class StoreFacts {
  readonly listed = input.required<ListedStore>();

  /** Si el precio ya se dice en otra parte. */
  readonly hidePrice = input(false);

  protected readonly far = computed(() => {
    const { km } = this.listed();
    return km === null ? null : distanceText(km);
  });
  protected readonly from = computed(() => {
    const { fromPrice } = this.listed().store;
    return fromPrice === null || this.hidePrice() ? null : `Desde ${formatMoney(fromPrice)}`;
  });
}
