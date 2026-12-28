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
      gap: calc(14 * var(--u)) calc(20 * var(--u));
      grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      min-height: 0;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    /* Cada pedido en su placa: de lejos, un número no se confunde con el nombre del de junto. */
    li {
      display: flex;
      align-items: center;
      gap: calc(34 * var(--u));
      min-width: 0;
      min-height: 0;
      padding: 0 calc(28 * var(--u));
      border-radius: calc(26 * var(--u));
      background: var(--plate);
    }

    .number {
      flex: none;
      min-width: calc(var(--digits) * 0.6em);
      color: var(--number-color, inherit);
      font: 400 var(--number) / 1 var(--font-display);
    }

    /* --letters lo da cada nombre y --room, cuántas caben: uno largo se achica un poco antes de cortarse. */
    .name {
      overflow: hidden;
      font-size: calc(var(--name) * clamp(0.7, var(--room) / var(--letters), 1));
      font-weight: 700;
      line-height: 1.2;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .empty {
      display: grid;
      gap: calc(30 * var(--u));
      margin: auto;
      font-size: calc(60 * var(--u));
      font-weight: 700;
      line-height: 1.25;
      text-align: center;
      text-wrap: balance;
    }

    .drawings {
      display: flex;
      justify-content: center;
    }

    .drawings img {
      width: calc(250 * var(--u));
      height: calc(250 * var(--u));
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
              <span class="name" [style.--letters]="order.customerName.length">{{
                order.customerName
              }}</span>
            }
          </li>
        }
      </ul>
    } @else {
      <div class="empty">
        @if (drawings().length > 0) {
          <div class="drawings">
            @for (drawing of drawings(); track drawing) {
              <img [src]="'arte/' + drawing + '-480.webp'" width="480" height="480" alt="" />
            }
          </div>
        }
        <p>{{ empty() }}</p>
      </div>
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

  /** Se antojan mientras no hay nadie a quien llamar. */
  readonly drawings = input<readonly string[]>([]);

  /** Con "9" y "B12" en la misma lista, los nombres empiezan parejos. */
  protected readonly digits = computed(() =>
    Math.max(2, ...this.page().orders.map((order) => orderNumber(order).length)),
  );
}
