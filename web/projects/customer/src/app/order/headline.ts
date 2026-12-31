import { formatMoney, formatTime } from 'shared';
import { PageOrder, StorePlace } from './order-page.types';

/** La hora se lee en el celular de quien va por su pedido. */
const timeHere = (at: string): string =>
  formatTime(at, Intl.DateTimeFormat().resolvedOptions().timeZone);

/** Lo único que la mayoría viene a ver, en pocas palabras. */
export function headlineOf(order: PageOrder, now: number): string {
  switch (order.status) {
    case 'open':
      // A quien ordenó desde la app le importa a qué hora salir, no cuántos van antes.
      if (order.promisedAt) {
        return Date.parse(order.promisedAt) > now
          ? `Listo como a las ${timeHere(order.promisedAt)}`
          : 'Ya casi está';
      }

      return order.ahead === 0
        ? '¡Sigues tú!'
        : order.ahead === 1
          ? '1 va antes que tú'
          : `${String(order.ahead)} van antes que tú`;
    case 'ready':
      return '¡Antojo listo!';
    case 'delivered':
      return 'Entregado. ¡Provecho!';
    case 'cancelled':
      return 'Pedido cancelado';
  }
}

/** Qué hacer ahora, si hay algo que hacer. */
export function hintOf(order: PageOrder, place: StorePlace | null): string | null {
  switch (order.status) {
    case 'open':
      return order.promisedAt ? 'Ya lo aceptaron. Te avisamos aquí cuando esté listo.' : null;
    case 'ready': {
      const where = place ? `Pasa por él a ${place.address}.` : 'Recógelo en el mostrador.';
      return order.balance > 0 ? `${where} Pagas ${formatMoney(order.balance)}.` : where;
    }
    case 'cancelled':
      return place
        ? 'La tienda lo canceló. Si tienes dudas, llámale.'
        : 'Si tienes dudas, pregunta en el mostrador.';
    default:
      return null;
  }
}

export type Step = 'done' | 'current' | 'pending';

/** Recibido, Preparando y Listo. Ya entregado, los tres están hechos. */
export function stepsOf(
  order: PageOrder,
): readonly { readonly name: string; readonly state: Step }[] {
  const reached =
    order.status === 'open' ? (order.started ? 1 : 0) : order.status === 'ready' ? 2 : 3;
  return ['Recibido', 'Preparando', 'Listo'].map((name, index) => ({
    name,
    state: index < reached ? 'done' : index === reached ? 'current' : 'pending',
  }));
}

export function paymentOf(order: PageOrder): string {
  if (order.balance > 0) {
    return `Pagas ${formatMoney(order.balance)} al recoger`;
  }

  return order.balance < 0 ? `Te devuelven ${formatMoney(-order.balance)}` : 'Ya está pagado';
}
