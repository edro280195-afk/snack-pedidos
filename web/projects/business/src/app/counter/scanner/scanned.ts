import { Order, Pickup, ShopState } from 'shared';
import { readOrderLink } from '../../customer-url';
import { needsAttention } from '../orders/open-orders';

/** Qué resultó ser lo que se escaneó. */
export type Scanned =
  | { readonly kind: 'waiting'; readonly order: Order }
  | { readonly kind: 'finished'; readonly order: Order }
  /** Lo mandó desde la app y nadie lo ha aceptado. */
  | { readonly kind: 'unanswered'; readonly pickup: Pickup }
  /** De aquí, pero de otro día. */
  | { readonly kind: 'missing' }
  | { readonly kind: 'elsewhere' }
  | { readonly kind: 'unknown' };

/** Se busca en lo que la tableta ya tiene: no pregunta a nadie, así que sirve sin internet y no enseña nada de otra tienda. */
export function identify(text: string, { business, orders, pickups }: ShopState): Scanned {
  const link = readOrderLink(text);
  if (link === null) {
    return { kind: 'unknown' };
  }

  const order = orders.find(({ publicToken }) => publicToken === link.publicToken);
  if (order !== undefined) {
    return { kind: needsAttention(order) ? 'waiting' : 'finished', order };
  }

  const pickup = pickups.find(({ publicToken }) => publicToken === link.publicToken);
  if (pickup !== undefined) {
    return { kind: 'unanswered', pickup };
  }

  return { kind: link.slug === business.slug ? 'missing' : 'elsewhere' };
}
