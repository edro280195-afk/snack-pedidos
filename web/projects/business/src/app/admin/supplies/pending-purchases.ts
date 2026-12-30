import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { formatDateTime, formatMoney, Sheet } from 'shared';
import { AdminPendingPurchase } from '../../api/types';
import { Session } from '../../session/session';
import { Settled, SettleForm } from '../../supplies/settle-form';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { SuppliesStore } from './supplies-store';

/** Dinero que salió de la caja para comprar y del que faltan cuentas. Aquí se anota qué llegó; el dinero no se mueve. */
@Component({
  selector: 'app-pending-purchases',
  imports: [ProblemNote, SettleForm, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './supplies.css'],
  styles: `
    /* Del mismo color que en Caja: es lo mismo. */
    li.row:not(.key) {
      min-height: 76px;
      background: var(--elote);
      box-shadow: none;
    }

    .row p {
      margin: 0;
    }
  `,
  template: `
    @if (rows().length > 0) {
      <section>
        <div class="title"><h2>Falta anotar</h2></div>
        <ul class="list">
          @for (row of rows(); track row.purchase.movementId) {
            <li class="row">
              <div class="main">
                <strong>{{ row.purchase.reason }}</strong>
                <p>{{ row.missing }}</p>
                <p>{{ row.detail }}</p>
              </div>
              @if (!row.purchase.isBought) {
                <button type="button" class="button" (click)="start(row.purchase)">Anotar</button>
              }
            </li>
          }
        </ul>
      </section>
    }
    @if (open(); as sheet) {
      <al-sheet [wide]="true" heading="Anotar la compra" (closed)="close()">
        <app-settle-form
          [account]="sheet.purchase"
          [shelf]="store.shelf()"
          [atDrawer]="false"
          [saving]="action.busy()"
          (settled)="save(sheet.purchase, sheet.purchaseId, $event)"
        />
        <app-problem-note [message]="action.problem()" />
      </al-sheet>
    }
  `,
})
export class PendingPurchases {
  private readonly notices = inject(Notices);
  private readonly timezone = inject(Session).business()?.timezone ?? 'UTC';
  protected readonly store = inject(SuppliesStore);
  protected readonly action = new Action();

  /** La compra lleva su identificador desde que se abre: si la respuesta se pierde y se repite, no se guarda dos veces. */
  protected readonly open = signal<{
    readonly purchase: AdminPendingPurchase;
    readonly purchaseId: string;
  } | null>(null);
  protected readonly rows = computed(() =>
    this.store.content().pendingPurchases.map((purchase) => ({
      purchase,
      missing: purchase.isBought
        ? `Faltan ${formatMoney(purchase.left)} por regresar. Se reciben en Mostrador, Caja.`
        : `Salieron ${formatMoney(purchase.left)} de la caja.`,
      detail: `${purchase.person}, ${formatDateTime(purchase.createdAt, this.timezone)}`,
    })),
  );

  protected start(purchase: AdminPendingPurchase): void {
    this.action.problem.set(null);
    this.open.set({ purchase, purchaseId: crypto.randomUUID() });
  }

  protected close(): void {
    if (!this.action.busy()) {
      this.open.set(null);
    }
  }

  protected async save(
    { movementId }: AdminPendingPurchase,
    purchaseId: string,
    { purchase }: Settled,
  ): Promise<void> {
    const saved = await this.action.run(() =>
      this.store.settlePurchase(
        movementId,
        purchase && {
          purchaseId,
          lines: purchase.lines,
          supplierId: purchase.supplier?.id ?? null,
        },
      ),
    );
    if (saved) {
      this.open.set(null);
      this.notices.show(
        purchase
          ? `Compra guardada: ${formatMoney(purchase.total)}`
          : 'Listo, ya no falta anotarlo',
      );
    }
  }
}
