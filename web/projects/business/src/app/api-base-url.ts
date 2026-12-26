import { InjectionToken } from '@angular/core';

/** La define la compilación: angular.json en desarrollo y scripts/build.mjs en producción. */
declare const API_BASE_URL: string;

export const API_URL = new InjectionToken<string>('Dirección de la API', {
  factory: () => API_BASE_URL,
});
