import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CountResult, SupplyShelf } from '../api/types';

const URL = '/api/admin';

/** Lo que cualquiera puede hacer con los insumos desde su pantalla: ver cuánto hay, contar y contestar avisos. */
@Injectable({ providedIn: 'root' })
export class SuppliesApi {
  private readonly http = inject(HttpClient);

  readShelf(): Promise<SupplyShelf> {
    return firstValueFrom(this.http.get<SupplyShelf>(`${URL}/supplies/shelf`));
  }

  count(supplyId: string, quantity: number): Promise<CountResult> {
    return firstValueFrom(
      this.http.post<CountResult>(`${URL}/supplies/${supplyId}/count`, { quantity }),
    );
  }

  /** "Sí, comprar" lo agrega a la lista. "Después" no molesta hasta el siguiente día de venta. */
  async answer(alertId: string, answer: 'buy' | 'later'): Promise<void> {
    await firstValueFrom(this.http.post(`${URL}/stock-alerts/${alertId}/resolve`, { answer }));
  }
}
