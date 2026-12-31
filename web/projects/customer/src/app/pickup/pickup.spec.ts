import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { vi } from 'vitest';
import { StorePageData } from '../explore/store.types';
import { lastOrder } from '../order/last-order';
import {
  CustomerHost,
  EXAMPLE_MENU,
  EXAMPLE_ORDER,
  EXAMPLE_PLACE,
  examplePage,
  examplePickup,
} from '../testing/customer-host';
import { exampleStore, exampleStorePage } from '../testing/example-store';
import { Cart } from './cart';

const STORE = 'GET /elotes-luna/store';
const PLACE = 'POST /elotes-luna/pickups';
const page = (changes: Partial<StorePageData> = {}): StorePageData =>
  exampleStorePage({ store: exampleStore({ takesOrders: true }), receiving: true, ...changes });
const waiting = examplePage({
  store: { ...examplePage().store, place: EXAMPLE_PLACE },
  order: null,
  pickup: examplePickup(),
  canAddMore: false,
  menu: null,
});

const openStore = (body = page()): Promise<CustomerHost> =>
  CustomerHost.open('/elotes-luna', (host) => {
    host.answers.set(STORE, { status: 200, body });
    host.answers.set(PLACE, { status: 200, body: { token: 'enlace-luis' } });
    host.page = waiting;
  });

const refuse = (host: CustomerHost, code: string, title: string): void => {
  host.answers.set(PLACE, { status: 409, body: { code, title } });
};
/** Quién es. Se queda guardado para la siguiente vez. */
const introduce = async (host: CustomerHost): Promise<void> => {
  await host.write('input[name=customer]', 'Luis');
  await host.write('input[name=phone]', '8991234567');
};
const quantity = async (host: CustomerHost, label: string): Promise<void> => {
  host.element.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)?.click();
  await host.settle();
};

describe('Pide y recoge', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('se escoge, se revisa y se manda justo lo que se vio', async () => {
    const host = await openStore();
    expect(host.text).toContain('Pide desde aquí, pasa a recoger y paga en la tienda.');
    expect(host.button('Ver tu pedido')).toBeUndefined();

    await host.tap('Elote en vaso');
    await host.tap('Grande');
    await host.tap('Agregar $75');
    await host.tap('Agua fresca');
    await host.tap('Agregar $20.50');
    await host.tap('2 Ver tu pedido $95.50');
    expect(host.text).toContain('Recoges en Elotes Luna');
    expect(host.text).toContain('ahí le pagas al recogerlo');
    await quantity(host, 'Uno más');
    expect(host.button('Pedir por $170.50')).toBeDefined();

    await host.tap('Pedir por $170.50');
    expect(host.text).toContain('Escribe tu nombre');
    expect(host.text).toContain('Escribe tu teléfono de 10 números');
    await host.write('input[name=customer]', ' Luis ');
    await host.write('input[name=phone]', '899 123');
    await host.tap('Pedir por $170.50');
    expect(host.text).toContain('Escribe tu teléfono de 10 números');
    expect(host.callsTo('POST', '/pickups')).toEqual([]);

    await host.write('input[name=phone]', '+52 899 123 4567');
    await host.tap('Pedir por $170.50');
    expect(host.callsTo('POST', '/pickups')).toEqual([
      {
        requestId: expect.any(String) as string,
        customerName: 'Luis',
        phone: '8991234567',
        items: [
          { productId: '@corn', optionIds: ['@large'] },
          { productId: '@corn', optionIds: ['@large'] },
          { productId: '@water', optionIds: [] },
        ],
        total: 170.5,
      },
    ]);
    expect(host.url).toBe('/elotes-luna/p/enlace-luis');
    expect(host.text).toContain('Esperando que lo acepten');
    expect(lastOrder('elotes-luna')?.token).toBe('enlace-luis');
    expect(localStorage.getItem('antojo:telefono')).toBe('899 123 4567');
  });

  it.each([
    ['si la tienda no lo enciende', page({ store: exampleStore(), receiving: false })],
    ['si nadie puede contestar', page({ receiving: false })],
  ])('%s, solo se ve el menú', async (_, body) => {
    const host = await openStore(body);
    expect(host.text).toContain('pídelo en el mostrador');
    await host.tap('Papas preparadas');
    expect(host.button('Agregar')).toBeUndefined();
  });

  it('lo que escogió sigue ahí al regresar, y no se mezcla con otra tienda', async () => {
    const host = await openStore();
    await host.tap('Papas preparadas');
    await host.tap('Agregar $40');
    host.answers.set('GET /papas-sol/store', {
      status: 200,
      body: page({ store: exampleStore({ slug: 'papas-sol', takesOrders: true }) }),
    });
    await host.visit('/papas-sol');
    expect(host.button('1 Ver tu pedido')).toBeUndefined();
    await host.visit('/elotes-luna');
    expect(host.button('1 Ver tu pedido $40')).toBeDefined();
  });

  it('si se corta la señal, volver a tocar no lo pide doble', async () => {
    const host = await openStore();
    await host.tap('Papas preparadas');
    await host.tap('Agregar $40');
    await host.tap('1 Ver tu pedido');
    await introduce(host);
    host.network = 'down';
    await host.tap('Pedir por $40');
    expect(host.text).toContain('Sin internet. Intenta de nuevo.');
    host.network = 'ok';
    await host.tap('Pedir por $40');

    const [first, second] = host.callsTo('POST', '/pickups') as { requestId: string }[];
    expect(second.requestId).toBe(first.requestId);
    expect(host.url).toBe('/elotes-luna/p/enlace-luis');
  });

  it('si cambió un precio lo dice y enseña el nuevo antes de volver a pedir', async () => {
    const host = await openStore();
    await host.tap('Papas preparadas');
    await host.tap('Agregar $40');
    await host.tap('1 Ver tu pedido');
    await introduce(host);
    refuse(host, 'prices_changed', 'Cambió un precio. Revisa tu pedido');
    const products = EXAMPLE_MENU.products.map((product) =>
      product.id === '@chips' ? { ...product, basePrice: 45 } : product,
    );
    host.answers.set(STORE, { status: 200, body: page({ menu: { ...EXAMPLE_MENU, products } }) });
    await host.tap('Pedir por $40');
    expect(host.text).toContain('Cambió un precio. Revisa tu pedido');
    expect(host.button('Pedir por $45')).toBeDefined();
  });

  it('si algo se acabó dice cuál y no lo cobra', async () => {
    const host = await openStore();
    await host.tap('Papas preparadas');
    await host.tap('Agregar $40');
    await host.tap('Agua fresca');
    await host.tap('Agregar $20.50');
    await host.tap('2 Ver tu pedido');
    await introduce(host);
    refuse(host, 'product_sold_out', 'Se acaba de terminar. Elige otro');
    const products = EXAMPLE_MENU.products.filter(({ id }) => id !== '@chips');
    host.answers.set(STORE, { status: 200, body: page({ menu: { ...EXAMPLE_MENU, products } }) });
    await host.tap('Pedir por $60.50');
    expect(host.text).toContain('Ya no hay Papas preparadas.');
    expect(host.button('Pedir por $20.50')).toBeDefined();
  });

  it('con otro pedido en curso ofrece verlo', async () => {
    const host = await openStore();
    localStorage.setItem(
      'ultimo-pedido:elotes-luna',
      JSON.stringify({ token: 'enlace-12', storeName: 'Elotes Luna', seenAt: 1 }),
    );
    await host.tap('Papas preparadas');
    await host.tap('Agregar $40');
    await host.tap('1 Ver tu pedido');
    await introduce(host);
    refuse(host, 'pickup_in_progress', 'Ya tienes un pedido en esta tienda');
    await host.tap('Pedir por $40');
    const link = [...host.element.querySelectorAll('a')].find((a) =>
      a.textContent.includes('Ver mi pedido'),
    );
    expect(link?.getAttribute('href')).toBe('/elotes-luna/p/enlace-12');
  });

  it('caben hasta veinte', async () => {
    const host = await openStore();
    const cart = TestBed.inject(Cart);
    const [, chips] = EXAMPLE_MENU.products;
    for (let count = 0; count < 20; count++) {
      cart.add(chips, []);
    }

    await host.settle();
    await host.tap('Agua fresca');
    expect(host.text).toContain('Caben hasta 20 productos por pedido');
    expect(host.button('Agregar')?.disabled).toBe(true);
  });

  describe('mientras contestan', () => {
    const open = (): Promise<CustomerHost> =>
      CustomerHost.open('/elotes-luna/p/enlace-luis', (host) => {
        host.page = { ...waiting, serverTime: new Date().toISOString() };
        host.page = {
          ...host.page,
          pickup: examplePickup({ expiresAt: new Date(Date.now() + 272_000).toISOString() }),
        };
      });

    it('dice cuánto falta, dónde se recoge y ofrece avisarle', async () => {
      const host = await open();
      expect(host.text).toMatch(/Contestan en 4:3[0-3]/);
      expect(host.text).toContain('Pagas $55 al recoger');
      expect(host.text).toContain('Hidalgo 120, Centro, Monterrey');
      expect(host.text).toContain('Avísame cuando contesten');
      expect(host.text).not.toMatch(/Pedido \d/);
      expect(host.element.querySelector('app-pickup-pass')).toBeNull();
      expect(TestBed.inject(Title).getTitle()).toBe('Tu pedido · Elotes Luna');
    });

    it('al aceptarlo suena y la misma página ya es la de su pedido', async () => {
      const vibrate = vi.fn();
      vi.stubGlobal('navigator', Object.assign(navigator, { vibrate }));
      const host = await open();
      host.page = {
        ...waiting,
        pickup: null,
        order: { ...EXAMPLE_ORDER, promisedAt: new Date(Date.now() + 900_000).toISOString() },
        serverTime: new Date().toISOString(),
      };
      await host.announce(true);
      expect(host.text).toContain('Pedido 12');
      expect(host.text).toContain('Listo como a las');
      expect(host.text).toContain('Avísame cuando esté listo');
      expect(host.text).not.toContain('Cancelar pedido');
      expect(vibrate).toHaveBeenCalledTimes(1);
    });

    it('ya aceptado enseña su QR y su número hasta que lo recoge', async () => {
      const pass = (): Element | null => host.element.querySelector('app-pickup-pass');
      const promisedAt = new Date(Date.now() + 900_000).toISOString();
      const host = await open();
      for (const status of ['open', 'ready'] as const) {
        host.page = {
          ...waiting,
          pickup: null,
          order: { ...EXAMPLE_ORDER, promisedAt, status },
        };
        await host.announce(true);
        expect(pass()?.textContent).toMatch(/Pedido\s*12\s*Enséñalo al recoger/);
        expect(pass()?.querySelector('svg')?.getAttribute('aria-label')).toContain('QR');
      }

      // Aunque se vaya la señal al llegar, sigue ahí.
      host.network = 'down';
      await host.announce(true);
      expect(pass()).not.toBeNull();

      host.network = 'ok';
      host.page = {
        ...waiting,
        pickup: null,
        order: { ...EXAMPLE_ORDER, promisedAt, status: 'delivered' },
      };
      await host.announce(true);
      expect(pass()).toBeNull();
    });

    it('quien pidió en el mostrador ya está ahí: no necesita QR', async () => {
      const host = await CustomerHost.open('/elotes-luna/p/enlace-luis', (it) => {
        it.page = { ...waiting, pickup: null, order: { ...EXAMPLE_ORDER, status: 'ready' } };
      });
      expect(host.element.querySelector('app-pickup-pass')).toBeNull();
      expect(host.text).toContain('Pedido 12');
    });

    it.each([
      ['rejected', 'Hay mucha gente. No se te cobró nada.'],
      ['expired', 'Se canceló solo y no se te cobró nada.'],
    ] as const)('si queda en "%s" dice por qué', async (status, reason) => {
      const host = await open();
      host.page = {
        ...waiting,
        pickup: examplePickup({ status, rejectReason: 'Hay mucha gente' }),
      };
      await host.announce(true);
      expect(host.text).toContain(reason);
      expect(host.text).toContain('Volver al menú');
      expect(host.text).not.toContain('Contestan en');
      expect(host.text).not.toContain('Pagas $55');
    });

    it('se cancela confirmando, y si ya contestaron se ve en qué quedó', async () => {
      const host = await open();
      await host.tap('Cancelar pedido');
      await host.tap('No, seguir');
      expect(host.callsTo('POST', '/cancel')).toEqual([]);

      await host.tap('Cancelar pedido');
      host.page = { ...waiting, pickup: examplePickup({ status: 'cancelled' }) };
      await host.tap('Sí, cancelar');
      expect(host.callsTo('POST', '/cancel')).toEqual([null]);
      expect(host.text).toContain('Cancelaste tu pedido');
    });
  });

  it('si no lo aceptan, lo que escogió vuelve a estar en su pedido', async () => {
    const host = await openStore();
    await host.tap('Papas preparadas');
    await host.tap('Agregar $40');
    await host.tap('1 Ver tu pedido');
    await introduce(host);
    await host.tap('Pedir por $40');
    await host.visit('/elotes-luna');
    expect(host.button('1 Ver tu pedido')).toBeUndefined();

    host.page = { ...waiting, pickup: examplePickup({ status: 'expired' }) };
    await host.visit('/elotes-luna/p/enlace-luis');
    await host.visit('/elotes-luna');
    expect(host.button('1 Ver tu pedido $40')).toBeDefined();
  });

  it('cuando lo aceptan, lo siguiente empieza vacío', async () => {
    const host = await openStore();
    await host.tap('Papas preparadas');
    await host.tap('Agregar $40');
    await host.tap('1 Ver tu pedido');
    await introduce(host);
    await host.tap('Pedir por $40');
    host.page = { ...waiting, pickup: null, order: EXAMPLE_ORDER };
    await host.announce(true);
    await host.visit('/elotes-luna');
    expect(host.button('1 Ver tu pedido')).toBeUndefined();
    expect(localStorage.getItem('antojo:carrito:elotes-luna')).toBeNull();
  });
});
