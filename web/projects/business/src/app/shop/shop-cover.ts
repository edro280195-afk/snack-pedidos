import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Brand } from 'shared';
import { ShopStore } from './shop-store';

/** Lo que se ve mientras llegan los pedidos, o si no se pudieron cargar. */
@Component({
  selector: 'app-shop-cover',
  imports: [Brand],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 18px;
      padding: 24px;
      text-align: center;
    }
  `,
  template: `
    @if (shop.problem(); as problem) {
      <h1>No pudimos cargar</h1>
      <p role="alert">{{ problem }}</p>
      <button type="button" class="button button-primary" (click)="retry()">Reintentar</button>
    } @else {
      <al-brand />
      <p role="status">Cargando…</p>
    }
  `,
})
export class ShopCover {
  protected readonly shop = inject(ShopStore);

  protected retry(): void {
    void this.shop.start();
  }
}
