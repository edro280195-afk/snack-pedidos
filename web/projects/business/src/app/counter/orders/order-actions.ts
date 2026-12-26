import { inject, Injectable } from '@angular/core';
import { isActive, Order } from 'shared';
import { readProblem } from '../../api/problem';
import { Change, ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';

/** Lo que se hace con un pedido de un solo toque. Lo que se puede regresar avisa con "Deshacer". */
@Injectable({ providedIn: 'root' })
export class OrderActions {
  private readonly shop = inject(ShopStore);
  private readonly notices = inject(Notices);

  async deliver(order: Order): Promise<void> {
    if (await this.try({ type: 'order.deliver', payload: { orderId: order.id } })) {
      this.notices.showUndoable(`Pedido ${String(order.folio)} entregado`, () => {
        void this.try({ type: 'order.undoDeliver', payload: { orderId: order.id } });
      });
    }
  }

  /** Quien vende solo, sin pantalla de cocina, marca aquí que ya lo preparó. */
  async finish(order: Order): Promise<void> {
    const changes = order.items
      .filter((item) => isActive(item) && item.doneAt === null)
      .map((item): Change => ({
        type: 'item.setDone',
        payload: { orderId: order.id, itemId: item.id, done: true },
      }));
    if (await this.try(...changes)) {
      this.notices.show(`Pedido ${String(order.folio)} listo`);
    }
  }

  async setDone(order: Order, itemId: string, done: boolean): Promise<void> {
    await this.try({ type: 'item.setDone', payload: { orderId: order.id, itemId, done } });
  }

  offerUndoCancel(order: Order): void {
    this.notices.showUndoable(`Pedido ${String(order.folio)} cancelado`, () => {
      void this.try({ type: 'order.undoCancel', payload: { orderId: order.id } });
    });
  }

  private async try(...changes: readonly Change[]): Promise<boolean> {
    try {
      await this.shop.send(...changes);
      return true;
    } catch (error: unknown) {
      this.notices.warn(readProblem(error).message);
      return false;
    }
  }
}
