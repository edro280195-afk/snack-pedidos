import { HttpClient, httpResource } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { PurchaseLine } from 'shared';
import { firstValueFrom, Observable } from 'rxjs';
import {
  AdminSupplier,
  AdminSupplies,
  AdminSupply,
  RecipeAmount,
  SaveSupplier,
  SaveSupply,
  SupplyShelf,
} from '../../api/types';

const URL = '/api/admin';

const EMPTY: AdminSupplies = {
  supplies: [],
  productRecipes: [],
  optionRecipes: [],
  servings: [],
  alerts: [],
  suppliers: [],
  shoppingList: [],
  pendingPurchases: [],
};

/** Los insumos en Administración. Después de cada cambio los vuelve a leer, porque el cálculo es del servidor. */
@Injectable()
export class SuppliesStore {
  private readonly http = inject(HttpClient);
  private readonly resource = httpResource<AdminSupplies>(() => `${URL}/supplies`);

  readonly failed = computed(() => this.resource.error() !== undefined);
  readonly loaded = computed(() => this.resource.hasValue());
  /** Una API que falta publicar no manda todas las listas. */
  readonly content = computed(() =>
    this.resource.hasValue() ? { ...EMPTY, ...this.resource.value() } : EMPTY,
  );

  /** Lo que se usa hoy. Lo que se quitó se queda guardado aparte. */
  readonly supplies = computed(() => this.content().supplies.filter((supply) => supply.active));
  readonly suppliers = computed(() =>
    this.content().suppliers.filter((supplier) => supplier.active),
  );
  readonly shelf = computed<SupplyShelf>(() => ({
    supplies: this.supplies(),
    suppliers: this.suppliers(),
    shoppingList: this.content().shoppingList,
  }));

  /** Cambia con cada compra que se guarda aquí, para volver a leer el historial. */
  readonly purchasesSaved = signal(0);

  /** También los que ya se quitaron, para nombrarlos en el historial. */
  supply(id: string): AdminSupply | undefined {
    return this.content().supplies.find((supply) => supply.id === id);
  }

  reload(): void {
    this.resource.reload();
  }

  saveSupply(supply: AdminSupply | null, changes: SaveSupply): Promise<void> {
    return this.save('supplies', supply?.id, changes);
  }

  saveSupplier(supplier: AdminSupplier | null, changes: SaveSupplier): Promise<void> {
    return this.save('suppliers', supplier?.id, changes);
  }

  saveRecipe(
    kind: 'products' | 'options',
    ownerId: string,
    lines: readonly RecipeAmount[],
  ): Promise<void> {
    return this.change(this.http.put(`${URL}/recipes/${kind}/${ownerId}`, { lines }));
  }

  saveShoppingItem(
    supplyId: string,
    quantity: number | null,
    supplierId: string | null,
  ): Promise<void> {
    return this.change(this.http.put(`${URL}/shopping-list/${supplyId}`, { quantity, supplierId }));
  }

  removeShoppingItem(supplyId: string): Promise<void> {
    return this.change(this.http.delete(`${URL}/shopping-list/${supplyId}`));
  }

  /** Solo lo que no salió de la caja: eso se registra en el mostrador. */
  async savePurchase(lines: readonly PurchaseLine[], supplierId: string | null): Promise<void> {
    await this.change(
      this.http.post(`${URL}/purchases`, { purchaseId: crypto.randomUUID(), lines, supplierId }),
    );
    this.purchasesSaved.update((count) => count + 1);
  }

  /** Qué se compró con dinero que ya había salido de la caja. Sin compra, solo fue un pago. */
  async settlePurchase(
    movementId: string,
    purchase: {
      readonly purchaseId: string;
      readonly lines: readonly PurchaseLine[];
      readonly supplierId: string | null;
    } | null,
  ): Promise<void> {
    await this.change(this.http.post(`${URL}/pending-purchases/${movementId}`, { purchase }));
    this.purchasesSaved.update((count) => count + 1);
  }

  private save(kind: string, id: string | undefined, body: object): Promise<void> {
    return this.change(
      id === undefined
        ? this.http.post(`${URL}/${kind}`, body)
        : this.http.put(`${URL}/${kind}/${id}`, body),
    );
  }

  private async change(call: Observable<unknown>): Promise<void> {
    await firstValueFrom(call);
    this.reload();
  }
}
