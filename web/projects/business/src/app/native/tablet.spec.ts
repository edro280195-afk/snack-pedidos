import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EXAMPLE_SHOP } from '../testing/fake-shop';
import { MeDevice } from '../api/types';
import { OfflineAccess } from '../session/offline-access';
import { Session } from '../session/session';
import { ShopStore } from '../shop/shop-store';
import { device } from '../testing/people';
import { runTablet } from './tablet';
import { ShopPhotos, TabletPhotos } from './tablet-photos';

function open(linked: MeDevice | null) {
  const calls: string[] = [];
  const kept: ShopPhotos[] = [];
  const session = {
    state: signal('ready'),
    device: signal(linked),
    business: signal<{ slug: string } | null>({ slug: 'elotes-luna' }),
  };
  const shop = {
    state: signal<typeof EXAMPLE_SHOP | null>(null),
    online: signal(true),
    start: () => calls.push('empieza'),
    stop: () => calls.push('se detiene'),
  };
  const offline = { review: (people: readonly unknown[]) => calls.push(String(people.length)) };
  TestBed.configureTestingModule({
    providers: [
      { provide: Session, useValue: session },
      { provide: ShopStore, useValue: shop },
      { provide: OfflineAccess, useValue: offline },
    ],
  });
  const photos = { keep: (wanted: ShopPhotos) => kept.push(wanted) };
  TestBed.runInInjectionContext(() => {
    runTablet(photos as unknown as TabletPhotos);
  });
  TestBed.tick();
  return { calls, kept, session, shop };
}

describe('La app instalada, desde que se abre', () => {
  it('está al día en Mostrador y Cocina aunque nadie haya entrado', () => {
    const { calls, session } = open(device('counter'));
    expect(calls).toEqual(['empieza']);

    // Volver a leer la sesión no la reinicia; quitar la pantalla sí la detiene.
    session.device.set({ ...device('counter') });
    TestBed.tick();
    expect(calls).toEqual(['empieza']);
    session.device.set(null);
    TestBed.tick();
    expect(calls).toEqual(['empieza', 'se detiene']);
  });

  it('empieza de nuevo si la vinculan a otra tienda', () => {
    const { calls, session } = open(device('kitchen'));
    session.business.set({ slug: 'mariscos-sol' });
    TestBed.tick();
    expect(calls).toEqual(['empieza', 'empieza']);
  });

  it('sin vincular, o en la tele, no guarda pedidos', () => {
    expect(open(null).calls).toEqual([]);
    TestBed.resetTestingModule();
    expect(open(device('tv')).calls).toEqual([]);
  });

  it('con el estado de la tienda revisa quién puede entrar y baja las fotos que falten', () => {
    const { calls, kept, shop } = open(device('counter'));
    shop.state.set({
      ...EXAMPLE_SHOP,
      business: {
        ...EXAMPLE_SHOP.business,
        photosUrl: 'https://fotos.ejemplo.test/luna',
      },
      catalog: {
        ...EXAMPLE_SHOP.catalog,
        products: EXAMPLE_SHOP.catalog.products.map((product, index) => ({
          ...product,
          photoId: index === 0 ? 'elote' : null,
        })),
      },
    });
    TestBed.tick();
    expect(calls.at(-1)).toBe(String(EXAMPLE_SHOP.people.length));
    expect(kept).toEqual([
      { slug: 'elotes-luna', photosUrl: 'https://fotos.ejemplo.test/luna', photoIds: ['elote'] },
    ]);

    // Al volver el internet se intentan las que faltaron.
    shop.online.set(false);
    TestBed.tick();
    shop.online.set(true);
    TestBed.tick();
    expect(kept).toHaveLength(2);
  });
});
