import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon, Order, OrderItem, orderNumber, Sheet } from 'shared';
import { readProblem } from '../api/problem';
import { PersonChip } from '../session/person-chip';
import { PracticeStrip } from '../ui/practice-strip';
import { ConnectionBar } from '../shop/connection-bar';
import { openShop } from '../shop/open-shop';
import { RequestList } from '../shop/request-list';
import { pendingRequests } from '../shop/requests';
import { ShopCover } from '../shop/shop-cover';
import { Change, ShopStore } from '../shop/shop-store';
import { SuppliesSheet } from '../supplies/supplies-sheet';
import { Notices } from '../ui/notices';
import { settleGuard } from '../ui/settle-guard';
import { SoldOutSheet } from './sold-out-sheet';
import { SoundSheet } from './sound-sheet';
import { Sounds } from './sounds';
import { Station } from './station';
import { TicketCard } from './ticket-card';
import { soundFor, Ticket, ticketsFor } from './tickets';

/** Letras que caben en un aviso sin tapar lo que pasó. */
const LONGEST_NAME = 20;

/** Un cancelado se queda a la vista hasta que alguien diga "Enterado", pero ya no espera a nadie. */
const waitingIn = (tickets: readonly Ticket[]): number =>
  tickets.filter((ticket) => ticket.order.status !== 'cancelled').length;

/** La pantalla de cocina: qué preparar, en qué orden y qué cambió. */
@Component({
  selector: 'app-kitchen-page',
  imports: [
    ConnectionBar,
    Icon,
    PersonChip,
    PracticeStrip,
    RequestList,
    RouterLink,
    Sheet,
    ShopCover,
    SoldOutSheet,
    SoundSheet,
    SuppliesSheet,
    TicketCard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './kitchen-page.css',
  templateUrl: './kitchen-page.html',
})
export class KitchenPage {
  /** Cocina abierta en la tableta del mostrador. */
  readonly atCounter = input(false);

  private readonly notices = inject(Notices);
  private readonly station = inject(Station);
  protected readonly shop = inject(ShopStore);
  protected readonly sounds = inject(Sounds);

  protected readonly sheet = signal<'view' | 'sound' | 'sold-out' | 'supplies' | null>(null);
  protected readonly alerts = computed(() => this.shop.state()?.stockAlerts.length ?? 0);
  protected readonly volume = computed(() => this.station.settings().volume);

  /** Una categoría sin productos solo estorba. */
  protected readonly categories = computed(() => {
    const catalog = this.shop.state()?.catalog;
    return (catalog?.categories ?? []).filter((category) =>
      catalog?.products.some((product) => product.categoryId === category.id),
    );
  });

  /** Si el dueño quitó esa categoría, se vuelve a ver todo: así ningún pedido queda escondido. */
  protected readonly category = computed(() => {
    const id = this.station.settings().categoryId;
    return this.categories().find((category) => category.id === id) ?? null;
  });
  private readonly categoryId = computed(() => this.category()?.id ?? null);

  private readonly orders = computed(() => this.shop.state()?.orders ?? null);

  /** Lo que se puede ver en esta pantalla, con cuántos pedidos esperan en cada parte. */
  protected readonly parts = computed(() =>
    [{ id: null, name: 'Todo', artKey: null }, ...this.categories()].map((part) => ({
      id: part.id,
      name: part.name,
      artKey: part.artKey,
      waiting: waitingIn(ticketsFor(this.orders() ?? [], part.id)),
    })),
  );
  protected readonly tickets = computed(() => ticketsFor(this.orders() ?? [], this.categoryId()));
  protected readonly requests = computed(() => pendingRequests(this.orders() ?? []));
  protected readonly inLine = computed(() => waitingIn(this.tickets()));

  private readonly isSettled = settleGuard(() =>
    [
      ...this.requests().map((request) => request.item.id),
      ...this.tickets().map((ticket) => ticket.order.id),
    ].join(),
  );
  private heard: readonly Order[] | null = null;

  constructor() {
    this.station.load();
    inject(DestroyRef).onDestroy(this.sounds.prepare());
    openShop();

    effect(() => {
      const orders = this.orders();
      if (orders === null) {
        return;
      }

      const sound =
        this.heard === null
          ? null
          : soundFor(
              this.heard,
              orders,
              untracked(() => this.categoryId()),
            );
      this.heard = orders;
      if (sound !== null) {
        this.sounds.play(sound);
      }
    });
  }

  protected showOnly(categoryId: string | null): void {
    this.station.showOnly(categoryId);
    this.sheet.set(null);
  }

  protected async toggle(ticket: Ticket, item: OrderItem): Promise<void> {
    if (!this.isSettled()) {
      return;
    }

    const saving = this.send(this.setDone(ticket.order, item, item.doneAt === null));
    // El cambio ya se ve sin esperar a la API: si la tarjeta se fue, terminó.
    if (!this.tickets().some((left) => left.order.id === ticket.order.id)) {
      const isReady = this.orders()?.find((order) => order.id === ticket.order.id)?.status;
      this.notices.showUndoable(
        `${shortNameOf(ticket.order)}: ${isReady === 'ready' ? 'listo' : 'tu parte está lista'}`,
        () => void this.send(this.setDone(ticket.order, item, false)),
      );
    }

    await saving;
  }

  protected async acknowledge(ticket: Ticket, items: readonly OrderItem[]): Promise<void> {
    await this.send(
      ...items.map((item): Change => ({
        type: 'item.ackCancel',
        payload: { orderId: ticket.order.id, itemId: item.id },
      })),
    );
  }

  private setDone(order: Order, item: OrderItem, done: boolean): Change {
    return { type: 'item.setDone', payload: { orderId: order.id, itemId: item.id, done } };
  }

  private async send(...changes: readonly Change[]): Promise<void> {
    try {
      await this.shop.send(...changes);
    } catch (error: unknown) {
      this.notices.warn(readProblem(error).message);
    }
  }
}

/** El aviso dice de quién es y qué pasó. Un nombre larguísimo no dejaría leer lo segundo. */
function shortNameOf(order: Order): string {
  const name = order.customerName;
  if (name === null) {
    return orderNumber(order);
  }

  const start = name.slice(0, LONGEST_NAME + 1);
  const end = start.lastIndexOf(' ');
  const short =
    name.length <= LONGEST_NAME ? name : `${start.slice(0, end > 0 ? end : LONGEST_NAME)}…`;
  return `${orderNumber(order)} ${short}`;
}
