import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { formatDateTime, formatMoney, Icon } from 'shared';
import { SupplierPayment, SupplierPayments } from '../../api/types';
import { Session } from '../../session/session';
import { Action } from '../../ui/action';
import { ProblemNote } from '../../ui/problem-note';

const KINDS: Readonly<Record<SupplierPayment['kind'], string>> = {
  purchase: 'Compra, con la caja',
  purchase_aside: 'Compra, pagada aparte',
  payment: 'Solo un pago',
  pending: 'Falta anotar qué llegó',
};

/** Cuánto se le ha pagado a un proveedor, cuándo y quién sacó el dinero. */
@Component({
  selector: 'app-supplier-payments',
  imports: [Icon, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  styles: `
    :host {
      display: block;
      margin-bottom: 24px;
    }

    details {
      margin-top: 0;
    }

    summary {
      justify-content: space-between;
      width: 100%;
    }

    ul {
      margin: 12px 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 12px 4px;
      border-bottom: 2px solid var(--agua-suave);
    }

    li span {
      flex: 1;
      min-width: 0;
      color: var(--gris);
    }

    li b {
      display: block;
      color: var(--tinta);
    }

    li strong {
      font-size: 19px;
    }
  `,
  template: `
    <details>
      <summary class="button">
        <span>Pagos{{ lastMonth() }}</span> <al-icon name="next" [size]="20" />
      </summary>
      <ul>
        @for (row of rows(); track row.id) {
          <li>
            <span
              ><b>{{ row.kind }}</b> {{ row.detail }}</span
            >
            <strong>{{ row.amount }}</strong>
          </li>
        } @empty {
          @if (loaded()) {
            <li>Todavía no hay pagos anotados.</li>
          }
        }
      </ul>
      <app-problem-note [message]="action.problem()" />
      @if (hasMore()) {
        <button type="button" class="button" [disabled]="action.busy()" (click)="showMore()">
          Ver más
        </button>
      }
    </details>
  `,
})
export class SupplierPaymentsList implements OnInit {
  readonly supplierId = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly timezone = inject(Session).business()?.timezone ?? 'UTC';
  private readonly payments = signal<readonly SupplierPayment[]>([]);
  private readonly total = signal<number | null>(null);
  protected readonly action = new Action();
  protected readonly hasMore = signal(false);
  protected readonly loaded = computed(() => this.total() !== null);

  /** ": $1,350 en 30 días". */
  protected readonly lastMonth = computed(() => {
    const total = this.total();
    return total === null ? '' : `: ${formatMoney(total)} en 30 días`;
  });
  protected readonly rows = computed(() =>
    this.payments().map((payment) => ({
      id: payment.id,
      kind: KINDS[payment.kind],
      detail: `${payment.person}, ${formatDateTime(payment.at, this.timezone)}`,
      amount: formatMoney(payment.amount),
    })),
  );

  ngOnInit(): void {
    void this.action.run(() => this.read([]));
  }

  protected async showMore(): Promise<void> {
    await this.action.run(() => this.read(this.payments()));
  }

  private async read(shown: readonly SupplierPayment[]): Promise<void> {
    const last = shown.at(-1);
    const page = await firstValueFrom(
      this.http.get<SupplierPayments>(`/api/admin/suppliers/${this.supplierId()}/payments`, {
        params: last ? { before: last.at } : {},
      }),
    );
    this.payments.set([...shown, ...page.payments]);
    this.total.set(page.lastMonth);
    this.hasMore.set(page.hasMore);
  }
}
