import { OrderLink } from './order-api';

const LAST = 'ultimo-pedido:';

/** El último pedido que se vio de una tienda. */
export interface KnownOrder extends OrderLink {
  readonly storeName: string;
  readonly seenAt: number;
}

/** Uno por tienda. No sale de este celular: solo le dice al icono y a la portada qué enseñar. */
export function rememberOrder({ business, token }: OrderLink, storeName: string): void {
  localStorage.setItem(LAST + business, JSON.stringify({ token, storeName, seenAt: Date.now() }));
}

export function lastOrder(business: string): KnownOrder | null {
  const saved = localStorage.getItem(LAST + business);
  if (saved === null) {
    return null;
  }

  // Antes se guardaba solo el número del enlace.
  return saved.startsWith('{')
    ? { business, ...(JSON.parse(saved) as Omit<KnownOrder, 'business'>) }
    : { business, token: saved, storeName: '', seenAt: 0 };
}

export function forgetOrder(business: string): void {
  localStorage.removeItem(LAST + business);
}

/** Los de todas las tiendas, primero el más nuevo. */
export function knownOrders(): readonly KnownOrder[] {
  return Object.keys(localStorage)
    .filter((key) => key.startsWith(LAST))
    .map((key) => lastOrder(key.slice(LAST.length)))
    .filter((order) => order !== null)
    .sort((one, other) => other.seenAt - one.seenAt);
}
