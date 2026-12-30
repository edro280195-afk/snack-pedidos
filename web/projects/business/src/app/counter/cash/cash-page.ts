import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { dayLabel, formatDateTime, formatMoney, formatTime, Icon, PendingPurchase } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { TransferReview } from '../orders/transfer-review';
import { BuySheet } from './buy-sheet';
import { MoveCashSheet } from './move-cash-sheet';
import { findPendingTransfers } from './pending-transfers';
import { SettleSheet } from './settle-sheet';

/** El dinero del día. No dice cuánto debería haber, para que el conteo del corte sea honesto. */
@Component({
  selector: 'app-cash-page',
  imports: [BuySheet, Icon, MoveCashSheet, RouterLink, SettleSheet, TransferReview],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './cash-page.css',
  template: `
    @if (day(); as day) {
      <header>
        <h1>Caja del {{ label(day) }}</h1>
        <p>
          Abrió {{ nameOf(day.openedBy) }} a las {{ time(day.openedAt) }} con
          <strong>{{ money(day.openingCash ?? 0) }}</strong>
        </p>
      </header>

      @if (shop.can('move_cash')) {
        <div class="moves">
          <button type="button" class="key" (click)="moving.set('in')">
            <al-icon name="plus" [size]="30" /> Meter dinero
          </button>
          <button type="button" class="key" (click)="moving.set('out')">
            <al-icon name="minus" [size]="30" /> Sacar dinero
          </button>
          <button
            type="button"
            class="key"
            [disabled]="shop.unconfirmed()"
            (click)="buying.set(true)"
          >
            <al-icon name="box" [size]="30" /> Registrar compra
          </button>
        </div>
      }

      <div class="today">
        @if (purchases().length > 0) {
          <section class="review">
            <h2>Falta anotar</h2>
            <ul>
              @for (purchase of purchases(); track purchase.movementId) {
                <li>
                  <span class="text">
                    <strong>{{ purchase.reason }}</strong>
                    @if (purchase.isBought) {
                      Falta que regresen <b>{{ money(purchase.left) }}</b>.
                    } @else {
                      Salieron <b>{{ money(purchase.left) }}</b>.
                    }
                    {{ nameOf(purchase.staffMemberId) }}, {{ since(purchase.createdAt) }}
                  </span>
                  @if (shop.can('move_cash')) {
                    <button
                      type="button"
                      class="button"
                      (click)="settling.set({ account: purchase, buying: false })"
                    >
                      {{ purchase.isBought ? 'Recibir' : 'Anotar' }}
                    </button>
                  }
                </li>
              }
            </ul>
          </section>
        }
        @if (transfers().length > 0) {
          <section class="review">
            <h2>Transferencias por revisar</h2>
            @for (entry of transfers(); track entry.payment.id) {
              <app-transfer-review [order]="entry.order" [payment]="entry.payment" />
            }
          </section>
        }

        <section>
          <h2>Entradas y salidas</h2>
          <ul>
            @for (movement of movements(); track movement.id) {
              <li>
                <al-icon
                  [class]="movement.kind"
                  [name]="movement.kind === 'in' ? 'plus' : 'minus'"
                  [size]="22"
                />
                <span class="text">
                  <strong>{{ movement.reason }}</strong>
                  {{ nameOf(movement.staffMemberId) }}, {{ time(movement.createdAt) }}
                </span>
                <strong class="amount">
                  {{ movement.kind === 'in' ? 'Entró' : 'Salió' }} {{ money(movement.amount) }}
                </strong>
              </li>
            } @empty {
              <li>Hoy no se ha metido ni sacado dinero.</li>
            }
          </ul>
        </section>
      </div>

      <div class="close">
        @if (shop.can('run_sales_day')) {
          <p>¿Ya terminó el día?</p>
          <a class="button button-strong" routerLink="/mostrador/corte">Hacer corte</a>
        } @else {
          <p>El corte lo hace {{ shop.whoCan('run_sales_day') }}.</p>
        }
      </div>
    }

    @if (buying()) {
      <app-buy-sheet (closed)="buying.set(false)" />
    }
    @if (moving(); as kind) {
      <app-move-cash-sheet [kind]="kind" (closed)="moving.set(null)" (bought)="writeDown($event)" />
    }
    @if (settling(); as open) {
      <app-settle-sheet
        [account]="open.account"
        [buying]="open.buying"
        (closed)="settling.set(null)"
      />
    }
  `,
})
export class CashPage {
  protected readonly shop = inject(ShopStore);
  protected readonly money = formatMoney;
  protected readonly label = dayLabel;

  protected readonly day = computed(() => this.shop.state()?.day ?? null);
  protected readonly movements = computed(() => [...(this.day()?.movements ?? [])].reverse());
  protected readonly transfers = computed(() =>
    findPendingTransfers(this.shop.state()?.orders ?? []),
  );
  protected readonly moving = signal<'in' | 'out' | null>(null);
  protected readonly buying = signal(false);

  /** Dinero que salió para comprar y del que faltan cuentas, aunque sea de otro día. */
  protected readonly purchases = computed(() => this.shop.state()?.pendingPurchases ?? []);

  /** Se guarda aparte de la lista: mientras se manda, ya no está pendiente y la hoja sigue abierta. */
  protected readonly settling = signal<{
    readonly account: PendingPurchase;
    readonly buying: boolean;
  } | null>(null);
  private readonly timezone = computed(() => this.shop.state()?.business.timezone ?? 'UTC');

  protected writeDown(movementId: string): void {
    const account = this.purchases().find((purchase) => purchase.movementId === movementId);
    if (account) {
      this.settling.set({ account, buying: true });
    }
  }

  protected time(at: string): string {
    return formatTime(at, this.timezone());
  }

  /** Lo de otro día lleva su fecha. */
  protected since(at: string): string {
    return Date.parse(at) < Date.parse(this.day()?.openedAt ?? '')
      ? formatDateTime(at, this.timezone())
      : this.time(at);
  }

  protected nameOf(id: string): string {
    return (
      this.shop.state()?.people.find((person) => person.id === id)?.name ?? 'Alguien que ya no está'
    );
  }
}
