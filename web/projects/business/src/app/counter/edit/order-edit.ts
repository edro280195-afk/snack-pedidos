import {
  Catalog,
  describeOptions,
  isActive,
  ItemOption,
  Order,
  OrderItem,
  priceOf,
  Product,
  subtractMoney,
  sumMoney,
} from 'shared';
import { Change } from '../../shop/shop-store';
import { DraftLine } from '../sell/draft';

/** Lo que se le ha movido a un pedido y todavía no se guarda. */
export interface OrderEdit {
  readonly added: readonly DraftLine[];
  /** Por producto del pedido, sus opciones nuevas. */
  readonly changed: ReadonlyMap<string, readonly ItemOption[]>;
  /** Por producto del pedido, por qué se quita. Sin motivo si cocina no lo había hecho. */
  readonly removed: ReadonlyMap<string, string | null>;
}

export interface EditLine {
  readonly id: string;
  /** "requested": lo pidió el cliente y falta contestarle. */
  readonly kind: 'kept' | 'changed' | 'removed' | 'added' | 'requested';
  readonly name: string;
  readonly categoryId: string;
  readonly photoId: string | null;
  readonly options: readonly ItemOption[];
  readonly oldOptions: readonly ItemOption[];
  readonly price: number;
  readonly oldPrice: number;
  readonly done: boolean;
  readonly reason: string | null;
  /** El producto del menú con el precio al que se vendió. Nada si ya no está en el menú. */
  readonly product: Product | null;
}

/**
 * El pedido como va a quedar. Parte de cómo está en este momento: si cocina hizo un producto mientras se editaba, sus
 * opciones ya no cambian y quitarlo necesita un motivo.
 */
export function editLines(order: Order, edit: OrderEdit, catalog: Catalog): readonly EditLine[] {
  const known = new Set(order.items.map((item) => item.id));
  return [
    ...order.items
      .filter((item) => isActive(item) || item.requestState === 'pending')
      .map((item) => readItem(item, edit, catalog)),
    ...edit.added
      .filter((line) => !known.has(line.id))
      .map((line): EditLine => ({
        id: line.id,
        kind: 'added',
        name: line.product.name,
        categoryId: line.product.categoryId,
        photoId: line.product.photoId,
        options: line.options,
        oldOptions: [],
        price: line.price,
        oldPrice: 0,
        done: false,
        reason: null,
        product: line.product,
      })),
  ];
}

/** Lo que se iba a quitar o a cambiar, pero cocina lo terminó antes de que se guardara. */
export function finishedMeanwhile(
  order: Order,
  edit: OrderEdit,
  catalog: Catalog,
): readonly EditLine[] {
  return order.items
    .filter((item) => isActive(item) && item.doneAt !== null)
    .map((item) => readItem({ ...item, doneAt: null }, edit, catalog))
    .filter(({ kind, reason }) => kind === 'changed' || (kind === 'removed' && reason === null));
}

function readItem(item: OrderItem, edit: OrderEdit, catalog: Catalog): EditLine {
  const product = soldProduct(item, catalog);
  const done = item.doneAt !== null;
  const kept: EditLine = {
    id: item.id,
    kind: item.requestState === 'pending' ? 'requested' : 'kept',
    name: item.productName,
    categoryId: item.categoryId,
    photoId: item.photoId,
    options: item.options,
    oldOptions: item.options,
    price: item.unitPrice,
    oldPrice: item.unitPrice,
    done,
    reason: null,
    product,
  };
  if (kept.kind === 'requested') {
    return kept;
  }

  const reason = edit.removed.get(item.id);
  if (reason !== undefined && (reason !== null || !done)) {
    return { ...kept, kind: 'removed', price: 0, reason };
  }

  const options = edit.changed.get(item.id);
  return options !== undefined && product !== null && !done && !sameOptions(options, item.options)
    ? { ...kept, kind: 'changed', options, price: priceOf(product, options) }
    : kept;
}

/** Si el menú subió de precio después de ordenar, a este cliente se le respeta el suyo. */
function soldProduct(item: OrderItem, catalog: Catalog): Product | null {
  const product = catalog.products.find((candidate) => candidate.id === item.productId);
  const extras = sumMoney(...item.options.map((option) => option.priceDelta));
  return product ? { ...product, basePrice: subtractMoney(item.unitPrice, extras) } : null;
}

function sameOptions(one: readonly ItemOption[], other: readonly ItemOption[]): boolean {
  const ids = new Set(one.map((option) => option.optionItemId));
  return ids.size === other.length && other.every((option) => ids.has(option.optionItemId));
}

export interface PlannedChange {
  readonly id: string;
  readonly verb: 'Agregas' | 'Cambias' | 'Quitas';
  readonly name: string;
  readonly detail: string;
  readonly amount: number;
}

/** Qué pasa si se guarda, dicho antes de hacerlo. */
export interface EditPlan {
  readonly order: Order;
  readonly changes: readonly PlannedChange[];
  readonly total: number;
  readonly difference: number;
  /** Lo que faltará por cobrar. Negativo: por devolver. */
  readonly balance: number;
  /** Ya no queda nada: es cancelar el pedido, no editarlo. */
  readonly empties: boolean;
}

export function planEdit(order: Order, lines: readonly EditLine[]): EditPlan {
  const touched = lines.filter((line) => line.kind !== 'kept' && line.kind !== 'requested');
  const difference = sumMoney(...touched.map((line) => subtractMoney(line.price, line.oldPrice)));
  return {
    order,
    changes: touched.map(describeChange),
    total: sumMoney(order.total ?? 0, difference),
    difference,
    balance: sumMoney(order.balance ?? 0, difference),
    empties: lines.every((line) => line.kind === 'removed'),
  };
}

function describeChange(line: EditLine): PlannedChange {
  const amount = subtractMoney(line.price, line.oldPrice);
  const about = { id: line.id, name: line.name, amount };
  switch (line.kind) {
    case 'removed':
      return { ...about, verb: 'Quitas', detail: line.reason ?? '' };
    case 'changed': {
      const [before, after] = [line.oldOptions, line.options].map(describeOptions);
      return { ...about, verb: 'Cambias', detail: `Antes: ${before}. Ahora: ${after}` };
    }
    default:
      return {
        ...about,
        verb: 'Agregas',
        detail: line.options.length > 0 ? describeOptions(line.options) : '',
      };
  }
}

/**
 * Los comandos, en un orden que siempre se puede: primero se agrega y al final se quita. Al revés, cambiar el único
 * producto por otro cancelaría el pedido a la mitad.
 */
export function toCommands(order: Order, lines: readonly EditLine[]): readonly Change[] {
  const added = lines.filter((line) => line.kind === 'added');
  const optionIds = (line: EditLine): readonly string[] =>
    line.options.map((option) => option.optionItemId);
  return [
    ...(added.length === 0
      ? []
      : [
          {
            type: 'order.addItems',
            payload: {
              orderId: order.id,
              items: added.map((line) => ({
                itemId: line.id,
                productId: line.product?.id ?? '',
                optionIds: optionIds(line),
                unitPrice: line.price,
              })),
            },
          } satisfies Change,
        ]),
    ...lines
      .filter((line) => line.kind === 'changed')
      .map((line): Change => ({
        type: 'item.update',
        payload: {
          orderId: order.id,
          itemId: line.id,
          optionIds: optionIds(line),
          unitPrice: line.price,
        },
      })),
    ...lines
      .filter((line) => line.kind === 'removed')
      .map((line): Change => ({
        type: 'item.cancel',
        payload: { orderId: order.id, itemId: line.id, reason: line.reason },
      })),
  ];
}
