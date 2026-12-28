import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface BarRow {
  readonly id: string;
  readonly name: string;
  /** Qué tan larga es la barra, comparada con las demás. */
  readonly size: number;
  /** El número al final de la barra. */
  readonly amount: string;
  readonly detail?: string;
}

/** Barras para comparar de un vistazo. Es una tabla: cada número está escrito y se puede leer en voz alta. */
@Component({
  selector: 'app-bar-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    table {
      width: 100%;
      border-collapse: collapse;
    }

    caption,
    thead {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    th,
    td {
      height: 40px;
      padding: 4px 0;
      text-align: left;
    }

    th {
      width: 1%;
      padding-right: 14px;
      font-weight: 600;
      white-space: nowrap;
    }

    .long th {
      width: 38%;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    .bar {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 700;
    }

    .bar span {
      flex: 0 1 calc((100% - 48px) * var(--part));
      height: 20px;
      border-radius: 0 4px 4px 0;
      background: var(--azul);
    }

    tr:hover .bar span {
      background: var(--tinta);
    }

    .detail {
      width: 1%;
      padding-left: 14px;
      text-align: right;
      white-space: nowrap;
    }
  `,
  template: `
    <table [class.long]="hasDetail()">
      <caption>
        {{
          caption()
        }}
      </caption>
      <thead>
        <tr>
          @for (heading of headings(); track heading) {
            <th scope="col">{{ heading }}</th>
          }
        </tr>
      </thead>
      <tbody>
        @for (row of rows(); track row.id) {
          <tr>
            <th scope="row">{{ row.name }}</th>
            <td>
              <div class="bar">
                <span [style.--part]="row.size / longest()"></span>{{ row.amount }}
              </div>
            </td>
            @if (hasDetail()) {
              <td class="detail">{{ row.detail }}</td>
            }
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class BarTable {
  readonly caption = input.required<string>();
  readonly headings = input.required<readonly string[]>();
  readonly rows = input.required<readonly BarRow[]>();
  protected readonly longest = computed(() => Math.max(1, ...this.rows().map((row) => row.size)));
  protected readonly hasDetail = computed(() =>
    this.rows().some((row) => row.detail !== undefined),
  );
}
