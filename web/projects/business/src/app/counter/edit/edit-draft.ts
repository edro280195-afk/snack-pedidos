import { computed, Injectable, signal } from '@angular/core';
import { ItemOption } from 'shared';
import { Draft } from '../sell/draft';
import { OrderEdit } from './order-edit';

const UNTOUCHED: Omit<OrderEdit, 'added'> = { changed: new Map(), removed: new Map() };

/** Los cambios sin guardar de un pedido. Siguen ahí si se va a otra pantalla y se regresa al mismo pedido. */
@Injectable({ providedIn: 'root' })
export class EditDraft {
  /** Lo que se agrega funciona igual que al tomar un pedido. */
  readonly added = new Draft();
  private readonly items = signal(UNTOUCHED);
  private orderId = '';

  readonly edit = computed((): OrderEdit => ({ ...this.items(), added: this.added.lines() }));

  useFor(orderId: string): void {
    if (this.orderId !== orderId) {
      this.orderId = orderId;
      this.clear();
    }
  }

  change(itemId: string, options: readonly ItemOption[]): void {
    this.items.update((items) => ({
      ...items,
      changed: new Map(items.changed).set(itemId, options),
    }));
  }

  remove(itemId: string, reason: string | null): void {
    this.items.update((items) => ({
      ...items,
      removed: new Map(items.removed).set(itemId, reason),
    }));
  }

  /** "Regresar" un producto que se iba a quitar. */
  keep(itemId: string): void {
    this.items.update((items) => {
      const removed = new Map(items.removed);
      removed.delete(itemId);
      return { ...items, removed };
    });
  }

  /** Todo lo que se le iba a hacer a un producto. */
  forget(itemId: string): void {
    this.keep(itemId);
    this.items.update((items) => {
      const changed = new Map(items.changed);
      changed.delete(itemId);
      return { ...items, changed };
    });
  }

  clear(): void {
    this.items.set(UNTOUCHED);
    this.added.clear();
  }

  restore(edit: OrderEdit): void {
    this.items.set({ changed: edit.changed, removed: edit.removed });
    this.added.restore(edit.added);
  }
}
