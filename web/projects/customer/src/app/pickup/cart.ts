import { computed, Injectable, signal } from '@angular/core';
import { Catalog, groupsOf, ItemOption, priceOf, Product, readChoice, sumMoney } from 'shared';

/** Los que caben en un pedido. La API revisa lo mismo. */
export const MAX_ITEMS = 20;

const KEY = 'antojo:carrito:';

interface SavedLine {
  readonly productId: string;
  readonly optionIds: readonly string[];
  readonly quantity: number;
  /** Para decir cuál ya no hay, si la tienda lo quitó. */
  readonly name: string;
}

interface Saved {
  /** El mismo mientras no cambie nada: si se corta la señal y toca otra vez, no lo pide doble. */
  readonly requestId: string;
  readonly lines: readonly SavedLine[];
  /** El enlace con el que se mandó. Si la tienda no lo acepta, todo vuelve a estar aquí. */
  readonly sentAs: string | null;
}

export interface CartLine {
  readonly key: string;
  readonly product: Product;
  readonly optionIds: readonly string[];
  readonly options: readonly ItemOption[];
  readonly quantity: number;
  /** De todas las piezas. */
  readonly price: number;
}

const keyOf = ({ productId, optionIds }: Pick<SavedLine, 'productId' | 'optionIds'>): string =>
  [productId, ...[...optionIds].sort()].join();

const start = (lines: readonly SavedLine[] = []): Saved => ({
  requestId: crypto.randomUUID(),
  lines,
  sentAs: null,
});

function read(business: string): Saved {
  const text = localStorage.getItem(KEY + business);
  return text === null ? start() : (JSON.parse(text) as Saved);
}

function write(business: string, saved: Saved): void {
  if (saved.lines.length === 0) {
    localStorage.removeItem(KEY + business);
  } else {
    localStorage.setItem(KEY + business, JSON.stringify(saved));
  }
}

/**
 * Lo que alguien va escogiendo de una tienda. Cada tienda tiene el suyo y no sale de este celular hasta que lo pide. Los
 * precios siempre son los del menú de ahora.
 */
@Injectable({ providedIn: 'root' })
export class Cart {
  private business = '';
  private readonly menu = signal<Catalog | null>(null);
  private readonly saved = signal<Saved>(start());

  private readonly wanted = computed(() => {
    const saved = this.saved();
    return saved.sentAs === null ? saved.lines : [];
  });

  readonly lines = computed(() => {
    const menu = this.menu();
    return menu === null ? [] : this.wanted().flatMap((line) => priced(line, menu) ?? []);
  });

  /** Lo que había escogido y la tienda ya no tiene. */
  readonly gone = computed(() => {
    const menu = this.menu();
    return menu === null
      ? []
      : this.wanted()
          .filter((line) => priced(line, menu) === null)
          .map((line) => line.name);
  });
  readonly count = computed(() => this.lines().reduce((sum, line) => sum + line.quantity, 0));
  readonly total = computed(() => sumMoney(...this.lines().map((line) => line.price)));
  readonly full = computed(() => this.count() >= MAX_ITEMS);

  get requestId(): string {
    return this.saved().requestId;
  }

  open(business: string, menu: Catalog): void {
    if (business !== this.business) {
      this.business = business;
      this.saved.set(read(business));
    }

    this.menu.set(menu);
  }

  add(product: Product, optionIds: readonly string[]): void {
    const line = { productId: product.id, optionIds, quantity: 1, name: product.name };
    const lines = this.current();
    const same = lines.find((one) => keyOf(one) === keyOf(line));
    this.keep(
      same === undefined
        ? [...lines, line]
        : lines.map((one) => (one === same ? { ...one, quantity: one.quantity + 1 } : one)),
    );
  }

  /** @param by Uno más o uno menos. En cero se quita. */
  change(key: string, by: 1 | -1): void {
    this.keep(
      this.current()
        .map((line) => (keyOf(line) === key ? { ...line, quantity: line.quantity + by } : line))
        .filter((line) => line.quantity > 0),
    );
  }

  /** Ya se mandó. Se guarda por si la tienda no puede. */
  sent(token: string): void {
    this.set({ ...this.saved(), sentAs: token });
  }

  /** La tienda lo aceptó: lo siguiente que pida empieza vacío. */
  accepted(business: string, token: string): void {
    this.answer(business, token, () => start());
  }

  /** No se pudo: lo que escogió sigue ahí para volver a pedirlo. */
  returned(business: string, token: string): void {
    this.answer(business, token, (saved) => start(saved.lines));
  }

  private answer(business: string, token: string, next: (saved: Saved) => Saved): void {
    const saved = read(business);
    if (saved.sentAs === token) {
      write(business, next(saved));
      if (business === this.business) {
        this.saved.set(read(business));
      }
    }
  }

  /** Lo que se puede pedir ahora. Lo que ya no hay se suelta con el primer cambio. */
  private current(): readonly SavedLine[] {
    return this.lines().map(({ product, optionIds, quantity }) => ({
      productId: product.id,
      optionIds,
      quantity,
      name: product.name,
    }));
  }

  private keep(lines: readonly SavedLine[]): void {
    this.set(start(lines));
  }

  private set(saved: Saved): void {
    this.saved.set(saved);
    write(this.business, saved);
  }
}

/** @returns Nulo si la tienda ya no lo tiene, o cambió sus opciones. */
function priced(line: SavedLine, menu: Catalog): CartLine | null {
  const product = menu.products.find(({ id }) => id === line.productId);
  if (product === undefined) {
    return null;
  }

  const groups = groupsOf(product, menu);
  const options = readChoice(groups, line.optionIds);
  const fits = groups.every((group) => {
    const chosen = group.options.filter(({ id }) => line.optionIds.includes(id)).length;
    return chosen >= group.minSelect && chosen <= group.maxSelect;
  });
  if (!fits || options.length !== line.optionIds.length) {
    return null;
  }

  return {
    key: keyOf(line),
    product,
    optionIds: line.optionIds,
    options,
    quantity: line.quantity,
    price: sumMoney(...Array.from({ length: line.quantity }, () => priceOf(product, options))),
  };
}
