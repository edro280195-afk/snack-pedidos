import { effect, inject } from '@angular/core';
import { DeviceRole } from 'shared';
import { OfflineAccess } from '../session/offline-access';
import { Session } from '../session/session';
import { OrderAlerts } from '../counter/pickups/order-alerts';
import { ShopStore } from '../shop/shop-store';
import { TabletPhotos } from './tablet-photos';

const SELLS: readonly DeviceRole[] = ['counter', 'kitchen'];

/** Lo que la app instalada hace desde que se abre, haya o no alguien usándola: estar al día. */
export function runTablet(photos: TabletPhotos): void {
  const session = inject(Session);
  const shop = inject(ShopStore);
  const offline = inject(OfflineAccess);
  // En la tele no existe.
  inject(OrderAlerts, { optional: true });

  let running: string | null = null;
  effect(() => {
    const device = session.device();
    const slug = session.business()?.slug;
    const wanted = device && slug && SELLS.includes(device.role) ? `${slug} ${device.id}` : null;
    if (session.state() !== 'ready' || wanted === running) {
      return;
    }

    running = wanted;
    if (wanted === null) {
      shop.stop();
    } else {
      void shop.start();
    }
  });

  effect(() => {
    const people = shop.state()?.people;
    if (people) {
      void offline.review(people);
    }
  });

  effect(() => {
    const state = shop.state();
    const slug = session.business()?.slug;
    if (shop.online() && state?.business.photosUrl && slug) {
      const { photosUrl } = state.business;
      const photoIds = state.catalog.products.flatMap(({ photoId }) => photoId ?? []);
      void photos.keep({ slug, photosUrl, photoIds });
    }
  });
}
