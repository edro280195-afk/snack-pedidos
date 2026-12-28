import { Injectable, signal } from '@angular/core';

/** Desde aquí caben a la vez el menú y el pedido: una tableta acostada o una laptop. */
const WIDE = '(min-width: 900px)';

/** Si las opciones y el pedido tienen su propia columna, o salen encima porque la pantalla es angosta. */
@Injectable({ providedIn: 'root' })
export class WideScreen {
  private readonly query = window.matchMedia(WIDE);
  private readonly current = signal(this.query.matches);
  readonly wide = this.current.asReadonly();

  constructor() {
    this.query.addEventListener('change', () => {
      this.current.set(this.query.matches);
    });
  }
}
