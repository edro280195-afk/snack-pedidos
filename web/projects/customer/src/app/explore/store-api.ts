import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MapPoint } from 'shared';
import { API_URL } from '../api-base-url';
import { FoundPlace, StoreList, StorePageData, StorePin } from './store.types';
import { Zone } from './zone';

const READ_TIMEOUT_MS = 10_000;

/** Un kilómetro, más o menos: alcanza para saber qué tienda queda más cerca y no dice en qué casa está. */
const DECIMALS = 2;

/** Qué se le antoja. Vacío y nulo es todo. */
export interface Wanted {
  readonly text: string;
  readonly craving: string | null;
}

const params = ({ here }: Zone, { text, craving }: Wanted): Record<string, string> => ({
  latitude: here.latitude.toFixed(DECIMALS),
  longitude: here.longitude.toFixed(DECIMALS),
  ...(text ? { text } : {}),
  ...(craving === null ? {} : { craving }),
});

/** Lo que cualquiera puede ver de las tiendas que decidieron aparecer. No lleva nada que diga quién pregunta. */
@Injectable({ providedIn: 'root' })
export class StoreApi {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  /** Un pedazo de las tiendas de alrededor, de la más cercana a la más lejana. */
  find(zone: Zone, wanted: Wanted, skip: number): Promise<StoreList> {
    return this.get('stores', {
      ...params(zone, wanted),
      ...(skip > 0 ? { skip } : {}),
    });
  }

  /** Las mismas, todas juntas para el mapa. */
  findPins(zone: Zone, wanted: Wanted): Promise<readonly StorePin[]> {
    return this.get('stores/map', params(zone, wanted));
  }

  /**
   * Las direcciones que se parecen a lo que escribió. Va en el cuerpo y no en el enlace, porque puede ser su casa.
   * @param near Dónde buscaba antes, para que salga primero lo de su ciudad.
   */
  findPlaces(text: string, near: MapPoint | null): Promise<readonly FoundPlace[]> {
    const around =
      near === null
        ? {}
        : {
            latitude: Number(near.latitude.toFixed(DECIMALS)),
            longitude: Number(near.longitude.toFixed(DECIMALS)),
          };
    return firstValueFrom(
      this.http.post<readonly FoundPlace[]>(
        `${this.apiUrl}/api/public/places`,
        { text, ...around },
        { timeout: READ_TIMEOUT_MS },
      ),
    );
  }

  /** @returns Nulo si esa tienda no aparece en Antojo Listo. */
  async page(business: string): Promise<StorePageData | null> {
    try {
      return await this.get<StorePageData>(`${encodeURIComponent(business)}/store`);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return null;
      }

      throw error;
    }
  }

  private get<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
    return firstValueFrom(
      this.http.get<T>(`${this.apiUrl}/api/public/${path}`, { params, timeout: READ_TIMEOUT_MS }),
    );
  }
}
