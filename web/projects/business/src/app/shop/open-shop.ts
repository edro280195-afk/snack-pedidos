import { DestroyRef, effect, inject } from '@angular/core';
import { Session } from '../session/session';
import { keepAwake } from './keep-awake';
import { ShopStore } from './shop-store';

/** Mientras la pantalla siga abierta, los pedidos están al día y la tableta no se apaga. */
export function openShop(): void {
  const shop = inject(ShopStore);
  const session = inject(Session);
  void shop.start();
  const release = keepAwake();
  inject(DestroyRef).onDestroy(() => {
    release();
    shop.stop();
  });

  // El dueño le quitó el acceso mientras tenía la tableta.
  effect(() => {
    if (shop.state() !== null && shop.person() === null && session.person()) {
      void session.recover();
    }
  });
}
