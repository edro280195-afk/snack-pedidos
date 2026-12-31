import { TestBed } from '@angular/core/testing';
import { Order, Pickup, SalesDay } from 'shared';
import { encode } from 'uqr';
import { vi } from 'vitest';
import { orderLink, readOrderLink } from '../../customer-url';
import { FakeAudio } from '../../testing/fake-audio';
import { FakeScanner } from '../../testing/fake-scanner';
import { EXAMPLE_SHOP } from '../../testing/fake-shop';
import { ShopHost } from '../../testing/shop-host';
import { Notices } from '../../ui/notices';
import { openQrReader } from './qr-reader';

const HERE = EXAMPLE_SHOP.business.slug;
const linkOf = (token: string, slug = HERE): string =>
  orderLink('https://pedido.ejemplo.test', slug, token);

const DAY: SalesDay = {
  id: 'dia-abierto',
  labelDate: '2026-12-31',
  sequence: 1,
  openedAt: '2026-12-31T20:00:00Z',
  openedBy: '@owner',
  openingCash: 500,
  isPractice: false,
  movements: [],
};

const order = (changes: Partial<Order> = {}): Order => ({
  id: 'pedido',
  salesDayId: DAY.id,
  folio: 45,
  folioLetter: null,
  customerName: 'Luis',
  status: 'ready',
  publicToken: 'enlace-de-luis',
  revision: 1,
  isPractice: false,
  createdBy: '@owner',
  createdAt: '2026-12-31T21:00:00Z',
  source: 'customer',
  promisedAt: '2026-12-31T21:15:00Z',
  phone: '8991234567',
  firstDoneAt: '2026-12-31T21:10:00Z',
  readyAt: '2026-12-31T21:12:00Z',
  deliveredAt: null,
  cancelledAt: null,
  cancelReason: null,
  items: [],
  total: 95,
  balance: 95,
  payments: [],
  noticeFailed: false,
  ...changes,
});

const pickup: Pickup = {
  id: 'de-ana',
  customerName: 'Ana',
  phone: '8991234567',
  collected: 0,
  total: 95,
  createdAt: new Date(Date.now() - 60_000).toISOString(),
  expiresAt: new Date(Date.now() + 240_000).toISOString(),
  publicToken: 'enlace-de-ana',
  items: [],
};

describe('El enlace que lleva el QR', () => {
  it('dice de qué tienda y de qué pedido es', () => {
    const read = { slug: 'elotes-luna', publicToken: 'aB3_-x' };
    expect(readOrderLink('https://pedido.ejemplo.test/elotes-luna/p/aB3_-x')).toEqual(read);
    expect(readOrderLink('http://localhost:4201/elotes-luna/p/aB3_-x/?de=aviso')).toEqual(read);
  });

  it.each([
    'hola',
    '',
    'https://pedido.ejemplo.test/elotes-luna',
    'https://pedido.ejemplo.test/elotes-luna/p/',
    'https://pedido.ejemplo.test/elotes-luna/p/uno/dos',
    'javascript:alert(1)/x/p/y',
    'WIFI:S:Casa;T:WPA;P:secreta;;',
  ])('no confunde cualquier otro QR con un pedido (%s)', (text) => {
    expect(readOrderLink(text)).toBeNull();
  });
});

describe('El lector de QR', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Una cámara que ve el código, dibujado cuadro por cuadro. */
  function seeing(text: string): HTMLVideoElement {
    const { data, size } = encode(text, { border: 4 });
    const scale = 6;
    const side = size * scale;
    const pixels = new Uint8ClampedArray(side * side * 4);
    for (let at = 0; at < side * side; at++) {
      const isDark =
        data[Math.floor(Math.floor(at / side) / scale)][Math.floor((at % side) / scale)];
      pixels.set([isDark ? 0 : 255, isDark ? 0 : 255, isDark ? 0 : 255, 255], at * 4);
    }

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => undefined,
      getImageData: () => ({ data: pixels }),
    } as unknown as null);
    const video = document.createElement('video');
    Object.defineProperty(video, 'videoWidth', { value: side });
    Object.defineProperty(video, 'videoHeight', { value: side });
    return video;
  }

  it('donde el equipo no trae uno, como iPhone, usa el nuestro', async () => {
    const video = seeing(linkOf('enlace-de-luis'));
    const read = await openQrReader();
    expect(await read(video)).toBe(linkOf('enlace-de-luis'));
    expect(await read(document.createElement('video'))).toBeNull();
  });

  it('si el del equipo existe pero no funciona, cambia al nuestro', async () => {
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        static getSupportedFormats(): Promise<readonly string[]> {
          return Promise.resolve(['qr_code']);
        }

        detect(): Promise<never> {
          return Promise.reject(new DOMException('sin servicio', 'NotSupportedError'));
        }
      },
    );
    const read = await openQrReader();
    expect(await read(seeing(linkOf('uno')))).toBe(linkOf('uno'));
  });
});

describe('Escanear el QR del cliente en Mostrador', () => {
  let scanner: FakeScanner;

  beforeEach(() => {
    localStorage.clear();
    scanner = FakeScanner.install();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const open = (
    orders: readonly Order[] = [order()],
    pickups: readonly Pickup[] = [],
  ): Promise<ShopHost> =>
    ShopHost.open({ path: '/mostrador/abiertos', state: { day: DAY, orders, pickups } });

  /** Lo que se escaneó no se pudo abrir: la hoja lo dice y sigue ahí. */
  async function scan(host: ShopHost, text: string, answer: string): Promise<void> {
    scanner.shows = text;
    await host.waitFor(() => host.text.includes(answer));
    expect(host.app.page.querySelector('app-scanner-sheet')).not.toBeNull();
  }

  /** Lo que se escaneó abre su pedido y la hoja se quita. */
  async function scanAndOpen(host: ShopHost, text: string): Promise<void> {
    scanner.shows = text;
    await host.waitFor(() => host.app.page.querySelector('app-scanner-sheet') === null);
    expect(host.app.page.querySelector('app-order-detail')).not.toBeNull();
  }

  it('abre justo ese pedido para cobrarlo y entregarlo, y apaga la cámara', async () => {
    FakeAudio.install({ blocked: false });
    const host = await open([order(), order({ id: 'otro', folio: 46, publicToken: 'otro' })]);
    await host.tap('Escanear QR');
    expect(host.text).toContain('Acerca el celular del cliente a la cámara');
    await scanAndOpen(host, linkOf('enlace-de-luis'));

    expect(host.app.page.querySelector('app-order-detail h2')?.textContent).toBe('Luis');
    expect(host.text).toContain('Cobrar y entregar');
    expect(scanner.opened).toEqual(['environment']);
    expect(scanner.on).toBe(0);
    expect(FakeAudio.notes).toBeGreaterThan(0);
    // Escanear no le hace nada al pedido.
    expect(host.shop.received).toHaveLength(0);
  });

  it('si todavía se prepara, lo abre y lo dice', async () => {
    const host = await open([order({ status: 'open', readyAt: null })]);
    await host.tap('Escanear QR');
    await scanAndOpen(host, linkOf('enlace-de-luis'));
    expect(TestBed.inject(Notices).notice()?.message).toBe(
      'El pedido 45 todavía se está preparando',
    );
  });

  it('si ya se entregó dice a qué hora y quién, y sigue mirando', async () => {
    const delivered = order({
      status: 'delivered',
      balance: 0,
      deliveredAt: '2026-12-27T01:40:00Z',
    });
    const host = await open([delivered, order({ id: 'otro', folio: 46, publicToken: 'otro' })]);
    host.shop.history = [
      { id: 'a', at: '2026-12-27T01:10:00Z', person: 'Beto', device: 'Barra', summary: 'Cobró' },
      { id: 'b', at: '2026-12-27T01:40:00.000Z', person: 'Caro', device: null, summary: 'Entregó' },
    ];
    await host.tap('Escanear QR');
    await scan(host, linkOf('enlace-de-luis'), 'Lo entregó Caro');
    expect(host.text).toMatch(/Pedido 45 de Luis Ya se entregó a las \d{1,2}:40 p\.m\. Lo/);

    await scanAndOpen(host, linkOf('otro'));
  });

  it('el que ya se entregó se puede ver entre los terminados', async () => {
    const host = await open([
      order({ status: 'delivered', balance: 0, deliveredAt: '2026-12-27T01:40:00Z' }),
    ]);
    await host.tap('Escanear QR');
    await scan(host, linkOf('enlace-de-luis'), 'Ya se entregó');
    await host.tap('Ver pedido');
    expect(host.app.page.querySelector('app-order-detail h2')?.textContent).toBe('Luis');
    expect(host.app.control('Terminados').getAttribute('aria-pressed')).toBe('true');
  });

  it('dice si está cancelado y por qué', async () => {
    const host = await open([
      order({
        status: 'cancelled',
        balance: 0,
        cancelledAt: '2026-12-27T01:40:00Z',
        cancelReason: 'Se arrepintió',
      }),
    ]);
    await host.tap('Escanear QR');
    await scan(host, linkOf('enlace-de-luis'), 'Está cancelado: Se arrepintió');
  });

  it('si nadie lo ha aceptado, manda a contestarlo', async () => {
    const host = await open([], [pickup]);
    await host.tap('Escanear QR');
    await scan(host, linkOf('enlace-de-ana'), 'Ana todavía espera respuesta');
  });

  it('de otra tienda no enseña nada, y otro QR no es un pedido', async () => {
    const host = await open();
    await host.tap('Escanear QR');
    await scan(host, linkOf('secreto', 'tacos-sol'), 'Ese pedido no es de esta tienda');
    expect(host.text).not.toMatch(/tacos|secreto/);
    await scan(host, linkOf('de-ayer'), 'No está entre los pedidos de hoy');
    await scan(host, 'https://otra.ejemplo.test/menu', 'Ese QR no es de un pedido');
  });

  it('cambia a la otra cámara y la recuerda en este equipo', async () => {
    const host = await open();
    await host.tap('Escanear QR');
    await host.waitFor(() => host.text.includes('Cambiar cámara'));
    await host.tap('Cambiar cámara');
    await host.waitFor(() => scanner.opened.length === 2 && scanner.on === 1);
    await host.tap('Cerrar', 'Escanear QR');
    expect(scanner.opened).toEqual(['environment', 'user', 'user']);
  });

  it('con una sola cámara no ofrece cambiarla', async () => {
    scanner.cameras = 1;
    const host = await open();
    await host.tap('Escanear QR');
    await host.waitFor(() => !host.text.includes('Abriendo la cámara'));
    expect(host.text).not.toContain('Cambiar cámara');
  });

  it.each([
    ['NotAllowedError', 'Falta permiso para usar la cámara'],
    ['NotFoundError', 'Este equipo no tiene cámara'],
    ['NotReadableError', 'Otra app está usando la cámara'],
    ['TypeError', 'No se pudo abrir la cámara'],
  ])('si no abre (%s) dice por qué y deja intentar otra vez', async (refusal, text) => {
    scanner.refusal = refusal;
    const host = await open();
    await host.tap('Escanear QR');
    await host.waitFor(() => host.text.includes(text));
    expect(host.text).toContain('búscalo por su número');

    scanner.refusal = null;
    await host.tap('Intentar de nuevo');
    await scanAndOpen(host, linkOf('enlace-de-luis'));
  });

  it('se apaga sola si nadie enseña nada, y sigue con un toque', async () => {
    const host = await open();
    await host.tap('Escanear QR');
    await host.waitFor(() => !host.text.includes('Abriendo la cámara'));
    const later = performance.now() + 61_000;
    const clock = vi.spyOn(performance, 'now').mockReturnValue(later);
    await vi.waitFor(() => {
      expect(scanner.on).toBe(0);
    });
    clock.mockRestore();
    await host.settle();
    expect(host.text).toContain('La cámara se apagó para ahorrar pila');

    await host.tap('Seguir escaneando');
    await scanAndOpen(host, linkOf('enlace-de-luis'));
  });

  it('al salir de la app no se queda prendida', async () => {
    const host = await open();
    await host.tap('Escanear QR');
    await host.waitFor(() => !host.text.includes('Abriendo la cámara'));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await host.settle();
    expect(scanner.on).toBe(0);
    expect(host.app.page.querySelector('app-scanner-sheet')).toBeNull();
  });

  it('donde no hay cómo usar la cámara, no ofrece escanear', async () => {
    vi.unstubAllGlobals();
    const host = await open();
    expect(host.text).toContain('Por entregar');
    expect(host.text).not.toContain('Escanear');
  });
});
