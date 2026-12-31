import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forgetOrder, KnownOrder, knownOrders } from '../order/last-order';
import { OrderApi } from '../order/order-api';
import { PageOrder } from '../order/order-page.types';

/** Un pedido en curso. */
export interface MyOrder {
  readonly business: string;
  readonly token: string;
  readonly storeName: string;
  /** Nulo si no se pudo preguntar cómo va, o si la tienda no lo ha aceptado. */
  readonly order: PageOrder | null;
  /** Lo ordenó desde la app y falta que contesten. */
  readonly asking: boolean;
}

/** Los más nuevos. Nadie espera más de cinco antojos a la vez. */
const MOST = 5;

/** Sin poder preguntar, uno de ayer ya no cuenta como en curso. */
const FRESH_MS = 86_400_000;

/** Los pedidos en curso de este celular, de todas las tiendas. Cada uno se le pregunta solo a su tienda. */
@Injectable({ providedIn: 'root' })
export class MyOrders {
  private readonly api = inject(OrderApi);

  /** @param askLatest En el icono de iPhone: pregunta también por los que se abrieron después en Safari. */
  async read(askLatest: boolean): Promise<readonly MyOrder[]> {
    const read = await Promise.all(
      knownOrders()
        .slice(0, MOST)
        .map((known) => this.readOne(known, askLatest)),
    );
    return read.filter((order) => order !== null);
  }

  private async readOne(known: KnownOrder, askLatest: boolean): Promise<MyOrder | null> {
    const { business } = known;
    const latest = askLatest ? await this.api.latestOrder(business).catch(() => null) : null;
    const token = latest ?? known.token;
    try {
      const { order, pickup, store } = await this.api.read({ business, token }, null);
      const asking = pickup?.status === 'pending';
      return asking || order?.status === 'open' || order?.status === 'ready'
        ? { business, token, storeName: store.name, order, asking }
        : null;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        forgetOrder(business);
        return null;
      }

      return Date.now() - known.seenAt < FRESH_MS
        ? { business, token, storeName: known.storeName, order: null, asking: false }
        : null;
    }
  }
}
