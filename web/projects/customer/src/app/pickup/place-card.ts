import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Icon } from 'shared';
import { directionsUrl } from '../explore/directions';
import { READ_PHONE } from '../notices/phone';
import { StorePlace } from '../order/order-page.types';

/** Dónde se recoge, cómo llegar y a quién llamar. */
@Component({
  selector: 'app-place-card',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      gap: 14px;
      padding: 20px;
      border-radius: var(--radius-l);
      background: var(--blanco);
    }

    h2 {
      font-size: 26px;
    }

    p {
      font-size: 18px;
      overflow-wrap: anywhere;
    }

    div {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }

    .button {
      flex: 1 1 140px;
      padding: 0 16px;
      white-space: nowrap;
    }
  `,
  template: `
    <h2>Recoges en</h2>
    <p>
      <strong>{{ name() }}</strong><br />{{ place().address }}, {{ place().city }}
    </p>
    <div>
      <a class="button" target="_blank" rel="noopener" [href]="directions()">
        <al-icon name="pin" [size]="24" /> Cómo llegar
      </a>
      @if (place().phone; as phone) {
        <a class="button" [href]="'tel:+52' + phone">
          <al-icon name="phone" [size]="24" /> Llamar
        </a>
      }
    </div>
  `,
})
export class PlaceCard {
  readonly name = input.required<string>();
  readonly place = input.required<StorePlace>();
  private readonly phone = inject(READ_PHONE)();
  protected readonly directions = computed(() =>
    directionsUrl({ name: this.name(), ...this.place() }, this.phone),
  );
}
