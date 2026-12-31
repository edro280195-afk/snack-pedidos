import { Location } from '@angular/common';

/** Si antes de esta pantalla hubo otra de la app. Quien llegó por un enlace no tiene a dónde regresar. */
export function canGoBack(location: Location): boolean {
  const state = location.getState() as { readonly navigationId?: number } | null;
  return (state?.navigationId ?? 1) > 1;
}
