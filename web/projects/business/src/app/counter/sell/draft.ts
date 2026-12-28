import { computed, Injectable, signal } from '@angular/core';
import { ItemOption, priceOf, Product, sumMoney } from 'shared';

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

  /** A nombre de quién va. Sigue escrito si se regresa de Cobrar a agregar algo. */
  readonly customerName = signal('');

  readonly lines = this.current.asReadonly();
  readonly total = computed(() => sumMoney(...this.current().map((line) => line.price)));

  /** Si la tableta se vinculó a otra tienda, lo que quedó a medias no es suyo. */
  useFor(deviceId: string): void {
    if (this.deviceId !== deviceId) {
      this.deviceId = deviceId;
      this.clear();
    }
  }

  /** Regresa el renglón nuevo, para poder cambiarle las opciones. */
  add(product: Product, options: readonly ItemOption[]): DraftLine {
    const line = { id: crypto.randomUUID(), product, options, price: priceOf(product, options) };
    this.current.update((lines) => [...lines, line]);
    return line;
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
    this.customerName.set('');
  }

  restore(lines: readonly DraftLine[]): void {
    this.current.set(lines);
  }
}
