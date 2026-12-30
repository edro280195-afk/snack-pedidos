import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { vi } from 'vitest';
import { Phone } from '../notices/phone';
import { CustomerHost, EXAMPLE_MENU, examplePage, pageItem } from '../testing/customer-host';
import { PageOrder } from './order-page.types';

const URL = '/elotes-luna/p/enlace-12';
const withOrder = (changes: Partial<PageOrder>): ReturnType<typeof examplePage> =>
  examplePage({ order: { ...examplePage().order, ...changes } });
const openOn = (phone: Phone): Promise<CustomerHost> =>
  CustomerHost.open(URL, undefined, () => phone);

describe('Página del pedido', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('dice cuánto falta, qué pidió y cuánto paga', async () => {
    const host = await CustomerHost.open(URL);

    expect(host.text).toContain('Elotes Luna');
    expect(host.text).toContain('Pedido 12');
    expect(host.text).toContain('4 van antes que tú');
    expect(host.text).toContain('Chico, Sin chile');
    expect(host.text).toContain('Pagas $55 al recoger');
    expect(TestBed.inject(Title).getTitle()).toBe('Pedido 12 · Elotes Luna');
  });

  it('si solo se movió la fila no vuelve a consultar', async () => {
    const host = await CustomerHost.open(URL);
    const before = host.calls.length;
    await host.announce(false, 1);

    expect(host.text).toContain('1 va antes que tú');
    expect(host.calls).toHaveLength(before);
  });

  it('el menú se baja una sola vez', async () => {
    const host = await CustomerHost.open(URL);
    await host.announce(true);

    const reads = host.calls.filter((call) => call.method === 'GET').map((call) => call.path);
    expect(reads.at(0)).toBe('/elotes-luna/orders/enlace-12');
    expect(reads.at(-1)).toBe('/elotes-luna/orders/enlace-12?menu=3');
    expect(host.text).toContain('¿Se te antojó algo más?');
  });

  it('cuando queda listo cambia el color, el título y suena una sola vez', async () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', Object.assign(navigator, { vibrate }));
    const host = await CustomerHost.open(URL);
    host.page = withOrder({ status: 'ready', started: true });
    await host.announce(true);
    await host.announce(true);

    expect(host.element.querySelector('app-order-page')?.className).toBe('ready');
    expect(host.text).toContain('¡Antojo listo!');
    expect(TestBed.inject(Title).getTitle()).toBe('¡Listo! Pedido 12');
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('si ya estaba listo al abrir, no suena', async () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', Object.assign(navigator, { vibrate }));
    const host = await CustomerHost.open(URL, (it) => {
      it.page = withOrder({ status: 'ready' });
    });

    expect(host.text).toContain('¡Antojo listo!');
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('con un enlace que no existe dice qué hacer y deja de preguntar', async () => {
    const host = await CustomerHost.open(URL, (it) => {
      it.answers.set('GET /elotes-luna/orders', { status: 404, body: null });
    });

    expect(host.text).toContain('No encontramos este pedido');
    expect(host.live.closed).toBe(1);
  });

  it.each([
    "/elotes-luna/p/'%20or%201%3D1%20--",
    '/elotes-luna/p/enlace%00',
    '/elotes%20luna/p/enlace-12',
  ])('con un enlace mal escrito (%s) lo dice sin preguntarle al servidor', async (url) => {
    const host = await CustomerHost.open(url);

    expect(host.text).toContain('No encontramos este pedido');
    expect(host.calls).toHaveLength(0);
  });

  it('sin internet deja lo último que supo', async () => {
    const host = await CustomerHost.open(URL);
    host.network = 'down';
    await host.announce(true);

    expect(host.text).toContain('4 van antes que tú');
    expect(host.text).toContain('Sin internet. Esto es lo último que supimos.');
  });

  it('si el celular se queda sin señal lo dice al momento, y al volver se quita solo', async () => {
    const host = await CustomerHost.open(URL);
    host.network = 'down';
    window.dispatchEvent(new Event('offline'));
    await host.settle();
    expect(host.text).toContain('Sin internet. Esto es lo último que supimos.');

    host.network = 'ok';
    window.dispatchEvent(new Event('online'));
    await host.settle();
    expect(host.text).not.toContain('Sin internet');
  });

  it('si se corta la conexión en vivo revisa de una vez si hay internet', async () => {
    const host = await CustomerHost.open(URL);
    host.live.listener?.connected(true);
    await host.settle();
    host.network = 'down';
    host.live.listener?.connected(false);
    await host.settle();

    expect(host.text).toContain('Sin internet. Esto es lo último que supimos.');
  });

  it('al cambiar de pedido ya no escucha la conexión del anterior', async () => {
    const host = await CustomerHost.open(URL);
    const previous = host.live.listener;
    previous?.connected(true);
    await host.settle();
    await TestBed.inject(Router).navigateByUrl('/elotes-luna/p/enlace-13');
    await host.settle();
    const before = host.calls.length;
    previous?.connected(false);
    window.dispatchEvent(new Event('offline'));
    await host.settle();

    expect(host.calls).toHaveLength(before + 1);
    expect(host.calls.at(-1)?.path).toContain('enlace-13');
  });

  it('si no conecta en vivo consulta cada 15 segundos, y si conecta ya no', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const host = await CustomerHost.open(URL);
    const reads = (): number => host.calls.filter((call) => call.method === 'GET').length;
    const first = reads();
    vi.advanceTimersByTime(15_000);
    await host.settle();
    expect(reads()).toBe(first + 1);

    // Al conectar pregunta una vez, por si algo cambió mientras tanto.
    host.live.listener?.connected(true);
    await host.settle();
    expect(reads()).toBe(first + 2);
    vi.advanceTimersByTime(60_000);
    await host.settle();
    expect(reads()).toBe(first + 2);
  });

  it('al volver a la pestaña consulta de nuevo', async () => {
    const host = await CustomerHost.open(URL);
    const before = host.calls.length;
    document.dispatchEvent(new Event('visibilitychange'));
    await host.settle();
    expect(host.calls).toHaveLength(before + 1);
  });

  describe('Pedir algo más', () => {
    it('manda el producto con sus opciones y muestra que lo están revisando', async () => {
      const host = await CustomerHost.open(URL);
      const [product] = EXAMPLE_MENU.products;
      await host.tap(product.name);
      host.page = withOrder({
        items: [pageItem(), pageItem({ id: 'otro', requestState: 'pending' })],
      });
      await host.tap('Pedir');

      expect(host.callsTo('POST', '/requests')).toEqual([
        expect.objectContaining({ productId: product.id, optionIds: ['@small'] }),
      ]);
      expect(host.text).toContain('Cocina lo está revisando');
      expect(host.button('Pedir')).toBeUndefined();
    });

    it('si se corta la señal y vuelve a tocar, es la misma solicitud', async () => {
      const host = await CustomerHost.open(URL);
      await host.tap(EXAMPLE_MENU.products[0].name);
      host.network = 'down';
      await host.tap('Pedir');
      expect(host.text).toContain('Sin internet. Intenta de nuevo.');
      host.network = 'ok';
      await host.tap('Pedir');

      const [first, second] = host.callsTo('POST', '/requests') as { requestId: string }[];
      expect(second.requestId).toBe(first.requestId);
    });

    it('sin nadie en el mostrador, dice que lo pida ahí', async () => {
      const host = await CustomerHost.open(URL, (it) => {
        it.answers.set('POST', {
          status: 409,
          body: { code: 'counter_away', title: 'Pídelo en el mostrador' },
        });
      });
      await host.tap(EXAMPLE_MENU.products[0].name);
      await host.tap('Pedir');
      expect(host.text).toContain('Pídelo en el mostrador');
    });

    it('si no se pudo, dice por qué', async () => {
      const host = await CustomerHost.open(URL, (it) => {
        it.page = withOrder({
          items: [pageItem({ requestState: 'rejected', rejectReason: 'Se acabó' })],
        });
      });
      expect(host.text).toContain('No se pudo: Se acabó');
    });

    it('el menú completo va por categorías, y tocar una lleva a ella sin esconder las demás', async () => {
      const [snack] = EXAMPLE_MENU.products;
      const more = ['Esquite', 'Nachos', 'Maruchan'].map((name, index) => ({
        ...snack,
        id: `mas-${String(index)}`,
        name,
      }));
      const host = await CustomerHost.open(URL, (it) => {
        it.page = examplePage({
          menu: { ...EXAMPLE_MENU, products: [...more, ...EXAMPLE_MENU.products] },
        });
      });
      expect(host.text).not.toContain('Agua fresca');

      await host.tap('Ver todo el menú');
      const titles = [...host.element.querySelectorAll('app-add-more h3')];
      expect(titles.map((title) => title.textContent)).toEqual(['Antojos', 'Bebidas']);

      await host.tap('Bebidas');
      expect(document.activeElement).toBe(titles[1]);
      expect(host.text).toContain('Esquite');
      expect(host.text).toContain('Agua fresca');
    });

    it('si el dueño lo apagó, no se ofrece', async () => {
      const host = await CustomerHost.open(URL, (it) => {
        it.page = examplePage({ canAddMore: false, menu: null });
      });
      expect(host.text).not.toContain('¿Se te antojó algo más?');
    });
  });

  describe('Avisos', () => {
    it('usa la llave de la tienda y confirma', async () => {
      const host = await CustomerHost.open(URL);
      host.page = examplePage({ notices: true });
      await host.tap('Avísame cuando esté listo');

      expect(host.push.calls).toEqual(['elotes-luna BAAA']);
      expect(host.text).toContain('Te avisaremos cuando esté listo.');

      host.page = examplePage();
      await host.tap('Ya no avisarme');
      expect(host.push.calls.at(-1)).toBe('quitar elotes-luna');
      expect(host.button('Avísame')).toBeDefined();
      expect(host.text).not.toContain('el aviso puede tardar');
    });

    it('en Android avisa que puede tardar y ofrece dejar la pantalla encendida', async () => {
      const request = vi.fn(() => Promise.resolve({ release: () => Promise.resolve() }));
      vi.stubGlobal('navigator', Object.assign(navigator, { wakeLock: { request } }));
      const host = await openOn({ way: 'ready', isApple: false, delaysNotices: true });
      const advised = (): boolean | undefined =>
        host.button('Mantener pantalla encendida')?.classList.contains('advised');
      expect(host.text).not.toContain('el aviso puede tardar');
      expect(advised()).toBe(false);

      host.page = examplePage({ notices: true });
      await host.tap('Avísame cuando esté listo');
      expect(host.text).toContain('Si guardas el celular, el aviso puede tardar.');
      expect(advised()).toBe(true);

      await host.tap('Mantener pantalla encendida');
      expect(request).toHaveBeenCalledWith('screen');
      expect(advised()).toBe(false);
    });

    it('si dice que no, la página sigue sirviendo', async () => {
      let way: Phone['way'] = 'ready';
      const host = await CustomerHost.open(URL, undefined, () => ({
        way,
        isApple: false,
        delaysNotices: true,
      }));
      host.push.answer = 'denied';
      way = 'blocked';
      await host.tap('Avísame cuando esté listo');

      expect(host.text).toContain('Déjala abierta y aquí te avisamos.');
      expect(host.button('Avísame')).toBeUndefined();
    });

    it('en iPhone enseña los 3 pasos y prepara el icono de esa tienda', async () => {
      const host = await openOn({ way: 'needs-home', isApple: true, delaysNotices: false });
      host.answers.set('POST /elotes-luna/orders/enlace-12/install', {
        status: 200,
        body: { code: 'codigo' },
      });
      await host.tap('Avísame cuando esté listo');

      expect(host.text).toContain('1. Toca Compartir');
      expect(host.text).toContain('2. Elige Agregar a inicio');
      expect(host.text).toContain('3. Abre el icono nuevo y toca Avísame');
      const manifest = document.head.querySelector<HTMLLinkElement>('link[rel="manifest"]');
      expect(manifest?.href).toBe(
        'https://api.ejemplo.test/api/public/elotes-luna/manifest?order=enlace-12&code=codigo',
      );
      expect(
        document.head.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')
          ?.content,
      ).toBe('Elotes Luna');

      await host.tap('Prefiero ver la página');
      expect(host.text).not.toContain('Agregar a inicio');
    });

    it('dentro de Instagram pide abrirlo en el navegador', async () => {
      const onApple = await openOn({ way: 'inside-app', isApple: true, delaysNotices: false });
      expect(onApple.text).toContain('ábrelo en Safari');
      expect(onApple.button('Copiar enlace')).toBeDefined();
    });
  });
});
