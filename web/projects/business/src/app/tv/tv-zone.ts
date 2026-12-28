import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { orderNumber, OrderNumberPipe } from 'shared';
import { Page } from './tv-rules';

/** Una mitad del tablero: "Preparando" o "Listos". Los colores y los tamaños de letra se los da el tablero. */
@Component({
  selector: 'app-tv-zone',
  imports: [OrderNumberPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: calc(20 * var(--u));
      min-width: 0;
      min-height: 0;
    }

    header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: calc(30 * var(--u));
    }

    h2 {
      font-size: calc(68 * var(--u));
    }

    header span {
      font-size: calc(44 * var(--u));
      font-weight: 700;
    }

    ul {
      display: grid;
      flex: 1;
      grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      min-height: 0;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      align-items: center;
      gap: calc(34 * var(--u));
      min-width: 0;
    }

    .number {
      flex: none;
      min-width: calc(var(--digits) * 0.6em);
      font: 400 var(--number) / 1 var(--font-display);
    }

    .name {
      overflow: hidden;
      font-size: var(--name);
      font-weight: 700;
      line-height: 1.2;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .empty {
      margin: auto 0;
      font-size: calc(60 * var(--u));
      font-weight: 700;
      line-height: 1.25;
    }
  `,
  template: `
    <header>
      <h2>{{ heading() }}</h2>
      @if (page().count > 1) {
        <span>{{ page().number }} de {{ page().count }}</span>
      }
    </header>
    @if (page().orders.length > 0) {
      <ul [style.--rows]="rows()" [style.--columns]="columns()" [style.--digits]="digits()">
        @for (order of page().orders; track order.id) {
          <li>
            <span class="number">{{ order | orderNumber }}</span>
            @if (order.customerName) {
              <span class="name">{{ order.customerName }}</span>
            }
          </li>
        }
      </ul>
    } @else {
      <p class="empty">{{ empty() }}</p>
    }
  `,
})
export class TvZone {
  readonly heading = input.required<string>();
  readonly page = input.required<Page>();
  readonly rows = input.required<number>();
  readonly columns = input.required<number>();
  /** Qué decir cuando no hay ninguno. */
  readonly empty = input.required<string>();

  /** Con "9" y "B12" en la misma lista, los nombres empiezan parejos. */
  protected readonly digits = computed(() =>
    Math.max(2, ...this.page().orders.map((order) => orderNumber(order).length)),
  );
}
