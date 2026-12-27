import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { dayLabel, formatMoney, formatTime, Icon } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { TransferReview } from '../orders/transfer-review';
import { BuySheet } from './buy-sheet';
import { MoveCashSheet } from './move-cash-sheet';
import { findPendingTransfers } from './pending-transfers';

/** El dinero del día. No dice cuánto debería haber, para que el conteo del corte sea honesto. */
@Component({
  selector: 'app-cash-page',
  imports: [BuySheet, Icon, MoveCashSheet, RouterLink, TransferReview],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './cash-page.css',
  template: `
    @if (day(); as day) {
      <header>
        <div>
          <h1>Caja del {{ label(day) }}</h1>
          <p>
            Abrió {{ nameOf(day.openedBy) }} a las {{ time(day.openedAt) }} con
            <strong>{{ money(day.openingCash ?? 0) }}</strong>
          </p>
        </div>
        @if (shop.can('run_sales_day')) {
          <a class="button button-primary" routerLink="/mostrador/corte">Hacer corte</a>
        }
      </header>

      @if (transfers().length > 0) {
        <section class="review">
          <h2>Transferencias por revisar</h2>
          @for (entry of transfers(); track entry.payment.id) {
            <app-transfer-review [order]="entry.order" [payment]="entry.payment" />
          }
        </section>
      }

      <section>
        <div class="title">
          <h2>Entradas y salidas</h2>
          @if (shop.can('move_cash')) {
            <button type="button" class="button" (click)="moving.set('in')">
              <al-icon name="plus" [size]="22" /> Meter dinero
            </button>
            <button type="button" class="button" (click)="moving.set('out')">
              <al-icon name="minus" [size]="22" /> Sacar dinero
            </button>
            <button
              type="button"
              class="button"
              [disabled]="shop.unconfirmed()"
              (click)="buying.set(true)"
            >
              <al-icon name="box" [size]="22" /> Registrar compra
            </button>
          }
        </div>
        <ul>
          @for (movement of movements(); track movement.id) {
            <li>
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

      @if (!shop.can('run_sales_day')) {
        <p class="note">El corte lo hace {{ shop.whoCan('run_sales_day') }}.</p>
      }
    }

    @if (buying()) {
      <app-buy-sheet (closed)="buying.set(false)" />
    }
    @if (moving(); as kind) {
      <app-move-cash-sheet [kind]="kind" (closed)="moving.set(null)" />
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

  protected time(at: string): string {
    return formatTime(at, this.shop.state()?.business.timezone ?? 'UTC');
  }

  protected nameOf(id: string): string {
    return (
      this.shop.state()?.people.find((person) => person.id === id)?.name ?? 'Alguien que ya no está'
    );
  }
}
