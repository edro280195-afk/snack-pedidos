import { ChangeDetectionStrategy, Component, inject, OnInit, output, signal } from '@angular/core';
import { formatMoney, Sheet } from 'shared';
import { SupplyShelf } from '../../api/types';
import { ConfirmPerson } from '../../session/confirm-person';
import { ShopStore } from '../../shop/shop-store';
import { PurchaseDraft, PurchaseForm } from '../../supplies/purchase-form';
import { SuppliesApi } from '../../supplies/supplies-api';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';

/** Una compra pagada con dinero de la caja: suma los insumos y la salida de efectivo se registra sola. */
@Component({
  selector: 'app-buy-sheet',
  imports: [ConfirmPerson, ProblemNote, PurchaseForm, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .summary {
      margin-bottom: 18px;
      font-size: 21px;
      text-align: center;
    }
  `,
  template: `
    <al-sheet
      [wide]="draft() === null"
      [heading]="draft() ? 'Pagar con la caja' : 'Registrar compra'"
      (closed)="close()"
    >
      @if (draft(); as purchase) {
        <p class="summary">
          Sacas <strong>{{ money(purchase.total) }}</strong>: {{ reasonFor(purchase) }}
        </p>
        <app-confirm-person [saving]="action.busy()" (confirmed)="save(purchase)" />
        <app-problem-note [message]="action.problem()" />
      } @else if (shelf(); as content) {
        @if (content.supplies.length > 0) {
          <app-purchase-form
            [shelf]="content"
            button="Pagar con la caja"
            (completed)="draft.set($event)"
          />
        } @else {
          <p>
            Todavía no hay insumos. Los agrega {{ shop.whoCan('manage_operation') }} en
            Administración.
          </p>
        }
      } @else {
        <app-problem-note [message]="action.problem()" />
        @if (action.busy()) {
          <p>Cargando…</p>
        }
      }
    </al-sheet>
  `,
})
export class BuySheet implements OnInit {
  readonly closed = output();

  private readonly api = inject(SuppliesApi);
  private readonly notices = inject(Notices);
  protected readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly shelf = signal<SupplyShelf | null>(null);
  protected readonly draft = signal<PurchaseDraft | null>(null);

  ngOnInit(): void {
    void this.action.run(async () => {
      this.shelf.set(await this.api.readShelf());
    });
  }

  protected reasonFor({ supplier }: PurchaseDraft): string {
    return supplier ? `Compra a ${supplier.name}` : 'Compra de insumos';
  }

  protected close(): void {
    if (!this.action.busy()) {
      this.closed.emit();
    }
  }

  protected async save(draft: PurchaseDraft): Promise<void> {
    const saved = await this.action.run(async () => {
      await this.shop.send({
        type: 'cash.move',
        payload: {
          movementId: crypto.randomUUID(),
          kind: 'out',
          reason: this.reasonFor(draft),
          amount: draft.total,
          purchase: {
            purchaseId: crypto.randomUUID(),
            supplierId: draft.supplier?.id,
            lines: draft.lines,
          },
        },
      });
    });
    if (saved) {
      this.notices.show(`Compra guardada: ${formatMoney(draft.total)}`);
      this.closed.emit();
    }
  }
}
