import { Injectable } from '@angular/core';
import { FoundPlace } from './store.types';
import { Zone } from './zone';

/** Se recuerda la dirección que escribió, o solo que usa su ubicación. Dónde está, nunca. */
const KEY = 'zona';
const AROUND = 'cerca';
const LOCATE_TIMEOUT_MS = 12_000;

/** Un punto de hace cinco minutos sirve igual para buscar antojos y no gasta batería. */
const LOCATE_MAX_AGE_MS = 300_000;

/** Dónde busca antojos quien usa este celular. */
@Injectable({ providedIn: 'root' })
export class Place {
  /** Lo que eligió la última vez. Nulo si no ha elegido, o si ya no quiere decir dónde está. */
  async resume(): Promise<Zone | null> {
    const saved = localStorage.getItem(KEY);
    if (saved === null) {
      return null;
    }

    if (saved !== AROUND) {
      return readAddress(saved);
    }

    return (await permission()) === 'denied' ? null : this.locate().catch(() => null);
  }

  /** Aquí pregunta el celular. La primera vez solo se llama cuando alguien toca "Usar mi ubicación". */
  async locate(): Promise<Zone> {
    const { coords } = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        timeout: LOCATE_TIMEOUT_MS,
        maximumAge: LOCATE_MAX_AGE_MS,
      });
    });
    localStorage.setItem(KEY, AROUND);
    return { here: { latitude: coords.latitude, longitude: coords.longitude }, name: null };
  }

  /** Dónde está ahora, solo si ya dio permiso: nunca le vuelve a preguntar. */
  async follow(): Promise<Zone | null> {
    return (await permission()) === 'granted' ? this.locate().catch(() => null) : null;
  }

  choose({ title, latitude, longitude }: FoundPlace): Zone {
    localStorage.setItem(KEY, JSON.stringify({ name: title, latitude, longitude }));
    return { here: { latitude, longitude }, name: title };
  }
}

function readAddress(saved: string): Zone | null {
  try {
    const { name, latitude, longitude } = JSON.parse(saved) as Record<string, unknown>;
    return typeof name === 'string' && typeof latitude === 'number' && typeof longitude === 'number'
      ? { here: { latitude, longitude }, name }
      : null;
  } catch {
    return null;
  }
}

/** Nulo si el navegador no sabe contestar: ya se verá al pedirla. */
async function permission(): Promise<PermissionState | null> {
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state;
  } catch {
    return null;
  }
}
