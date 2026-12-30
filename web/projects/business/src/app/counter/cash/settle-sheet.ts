import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { CashAdjustment, formatMoney, PendingPurchase, Sheet } from 'shared';
import { SupplyShelf } from '../../api/types';
import { ConfirmPerson } from '../../session/confirm-person';
import { ShopStore } from '../../shop/shop-store';
import { Settled, SettleForm } from '../../supplies/settle-form';
import { SuppliesApi } from '../../supplies/supplies-api';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';

/** En qué terminó el dinero que salió para comprar. Lo que sobró regresa a la caja sin volver a contarlo como venta. */
@Component({
  selector: 'app-settle-sheet',
  imports: [ConfirmPerson, ProblemNote, SettleForm, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .summary {
      margin-bottom: 18px;
      font-size: 21px;
      text-align: center;
    }

    .back {
      display: block;
      margin: 18px auto 0;
    }
  `,
  template: `
    <al-sheet
      [wide]="confirming() === null"
      [heading]="account().isBought ? 'Recibir lo que sobró' : 'Anotar la compra'"
      (closed)="close()"
    >
      @if (confirming(); as settled) {
        <p class="summary">
          Sacas otros <strong>{{ money(-settled.returned) }}</strong>
        </p>
        <app-confirm-person [saving]="action.busy()" (confirmed)="save(settled)" />
        <button
          type="button"
          class="button back"
          [disabled]="action.busy()"
          (click)="confirming.set(null)"
        >
          Regresar
        </button>
      }
      <div [hidden]="confirming() !== null">
        <app-settle-form
          [account]="account()"
          [shelf]="shelf()"
          [offline]="shop.unconfirmed()"
          [atDrawer]="true"
          [buying]="buying()"
          [saving]="action.busy()"
          (settled)="next($event)"
        />
      </div>
      <app-problem-note [message]="action.problem()" />
      @if (buying() && shelf() === null && action.busy()) {
        <p>Cargando…</p>
      }
    </al-sheet>
  `,
})
export class SettleSheet implements OnInit {
  readonly account = input.required<PendingPurchase>();
  /** Se acaba de sacar el dinero para anotar ahora mismo qué llegó. */
  readonly buying = input(false);
  readonly closed = output();

  private readonly api = inject(SuppliesApi);
  private readonly notices = inject(Notices);
  protected readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly shelf = signal<SupplyShelf | null>(null);
  protected readonly confirming = signal<Settled | null>(null);
  private readonly place = computed(
    () => this.shop.state()?.suppliers.find(({ id }) => id === this.account().supplierId)?.name,
  );

  ngOnInit(): void {
    if (!this.account().isBought && !this.shop.unconfirmed()) {
      void this.action.run(async () => {
        this.shelf.set(await this.api.readShelf());
      });
    }
  }

  protected close(): void {
    if (!this.action.busy()) {
      this.closed.emit();
    }
  }

  /** Para sacar más dinero se confirma quién es, como en cualquier salida. */
  protected async next(settled: Settled): Promise<void> {
    if (settled.returned < 0) {
      this.confirming.set(settled);
    } else {
      await this.save(settled);
    }
  }

  protected async save(settled: Settled): Promise<void> {
    const { purchase, returned } = settled;
    const saved = await this.action.run(async () => {
      await this.shop.send({
        type: 'cash.settle',
        payload: {
          movementId: this.account().movementId,
          purchase: purchase
            ? {
                purchaseId: crypto.randomUUID(),
                supplierId: purchase.supplier?.id,
                lines: purchase.lines,
              }
            : undefined,
          adjustment: this.adjustmentFor(settled),
          offline: this.shop.unconfirmed(),
        },
      });
    });
    if (saved) {
      const parts = [
        purchase ? `Compra guardada: ${formatMoney(purchase.total)}` : null,
        returned > 0 ? `Regresaron ${formatMoney(returned)} a la caja` : null,
      ].filter((part) => part !== null);
      this.notices.show(parts.length > 0 ? parts.join('. ') : 'Listo, ya no falta anotarlo');
      this.closed.emit();
    }
  }

  private adjustmentFor({ purchase, returned }: Settled): CashAdjustment | undefined {
    if (returned === 0) {
      return undefined;
    }

    const place = purchase?.supplier?.name ?? this.place();
    return {
      movementId: crypto.randomUUID(),
      reason:
        returned > 0 ? `Sobrante de ${place ?? 'la compra'}` : `Faltó para ${place ?? 'la compra'}`,
      amount: Math.abs(returned),
    };
  }
}
