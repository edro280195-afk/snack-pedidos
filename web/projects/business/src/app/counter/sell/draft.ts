import { computed, Injectable, signal } from '@angular/core';
import { Catalog, ItemOption, OptionGroup, Product, sumMoney, unitPrice } from 'shared';

/** Un producto del pedido que se está tomando. Cada pieza es un renglón: así cada una lleva sus opciones. */
export interface DraftLine {
  readonly id: string;
  readonly product: Product;
  readonly options: readonly ItemOption[];
  readonly price: number;
}

/**
 * El pedido que se está tomando. Sigue ahí si se va a Abiertos y se regresa. Al editar un pedido, otro borrador guarda lo
 * que se le agrega.
 */
@Injectable({ providedIn: 'root' })
export class Draft {
  private readonly current = signal<readonly DraftLine[]>([]);
  private deviceId = '';

  readonly lines = this.current.asReadonly();
  readonly total = computed(() => sumMoney(...this.current().map((line) => line.price)));

  /** Si la tableta se vinculó a otra tienda, lo que quedó a medias no es suyo. */
  useFor(deviceId: string): void {
    if (this.deviceId !== deviceId) {
      this.deviceId = deviceId;
      this.clear();
    }
  }

  add(product: Product, options: readonly ItemOption[]): void {
    const line = { id: crypto.randomUUID(), product, options, price: priceOf(product, options) };
    this.current.update((lines) => [...lines, line]);
  }

  change(id: string, options: readonly ItemOption[]): void {
    this.current.update((lines) =>
      lines.map((line) =>
        line.id === id ? { ...line, options, price: priceOf(line.product, options) } : line,
      ),
    );
  }

  /** La copia queda junto al original. */
  duplicate(id: string): void {
    this.current.update((lines) =>
      lines.flatMap((line) =>
        line.id === id ? [line, { ...line, id: crypto.randomUUID() }] : [line],
      ),
    );
  }

  remove(id: string): void {
    this.current.update((lines) => lines.filter((line) => line.id !== id));
  }

  clear(): void {
    this.current.set([]);
  }

  restore(lines: readonly DraftLine[]): void {
    this.current.set(lines);
  }
}

export function priceOf(product: Product, options: readonly ItemOption[]): number {
  return unitPrice(
    product.basePrice,
    options.map((option) => option.priceDelta),
  );
}

/** Los grupos de un producto, en el orden en que el dueño los puso. */
export function groupsOf(product: Product, catalog: Catalog): readonly OptionGroup[] {
  return product.optionGroupIds.flatMap(
    (id) => catalog.optionGroups.find((group) => group.id === id) ?? [],
  );
}
