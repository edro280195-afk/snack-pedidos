import { Phone } from '../notices/phone';
import { CustomerHost } from '../testing/customer-host';
import { exampleStore, exampleStorePage } from '../testing/example-store';

const phone = (changes: Partial<Phone>): (() => Phone) => {
  return () => ({ way: 'ready', isApple: false, isAndroid: false, ...changes });
};
const open = (as: () => Phone = phone({}), page = exampleStorePage()): Promise<CustomerHost> =>
  CustomerHost.open(
    '/elotes-luna',
    (host) => host.answers.set('GET /elotes-luna/store', { status: 200, body: page }),
    as,
  );
const link = (host: CustomerHost, text: string): string | null | undefined =>
  [...host.element.querySelectorAll('a')]
    .find((found) => found.textContent.includes(text))
    ?.getAttribute('href');

describe('Página de la tienda', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('enseña su menú con precio y las opciones de cada producto, sin poder pedir', async () => {
    const host = await open();
    expect(host.text).toContain('Elotes Luna');
    expect(host.text).toContain('Hidalgo 120, Centro, Monterrey');
    expect(host.text).toContain('pídelo en el mostrador');

    const [first] = exampleStorePage().menu.products;
    await host.tap(first.name);
    expect(host.text).toContain('Cuesta');
    expect(host.element.querySelector('al-sheet')?.textContent).toContain(first.name);
    expect(host.button('Pedir')).toBeUndefined();
    expect(host.callsTo('POST', '/requests')).toEqual([]);
  });

  it('se comparte su enlace; donde no se puede, se copia', async () => {
    const share = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator) as Navigator, { share }));
    const host = await open();
    await host.tap('Compartir');
    expect(share).toHaveBeenCalledWith({
      title: 'Elotes Luna',
      url: 'http://localhost:3000/elotes-luna',
    });

    vi.unstubAllGlobals();
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator) as Navigator, { clipboard: { writeText } }),
    );
    await host.tap('Compartir');
    expect(writeText).toHaveBeenCalledWith('http://localhost:3000/elotes-luna');
    expect(host.text).toContain('Enlace copiado');
  });

  it('quien llega por un enlace regresa a la portada', async () => {
    const host = await open();
    await host.tap('Regresar');
    expect(host.url).toBe('/');
  });

  it('enseña en el mapa dónde queda', async () => {
    const host = await open();
    expect(host.map.opened[0]).toMatchObject({
      center: { latitude: 25.6694, longitude: -100.3098 },
      still: true,
    });
  });

  it.each([
    ['Android', phone({ isAndroid: true }), 'geo:0,0?q=25.6694,-100.3098(Elotes%20Luna)'],
    ['iPhone', phone({ isApple: true }), 'https://maps.apple.com/?daddr=25.6694,-100.3098'],
    [
      'computadora',
      phone({}),
      'https://www.google.com/maps/dir/?api=1&destination=25.6694,-100.3098',
    ],
  ])('"Cómo llegar" abre los mapas en %s', async (_, as, url) => {
    expect(link(await open(as), 'Cómo llegar')).toBe(url);
  });

  it('"Llamar" solo sale si la tienda puso su teléfono', async () => {
    expect(link(await open(), 'Llamar')).toBe('tel:+528112345678');
  });

  it('sin teléfono no ofrece llamar', async () => {
    expect(
      link(await open(phone({}), exampleStorePage({ phone: null })), 'Llamar'),
    ).toBeUndefined();
  });

  it('si no hay nada disponible lo dice', async () => {
    const menu = { ...exampleStorePage().menu, categories: [], products: [] };
    const store = exampleStore({ attending: false, highlights: [] });
    const host = await open(phone({}), exampleStorePage({ menu, store }));
    expect(host.text).toContain('Por ahora no hay nada disponible');
    expect(host.text).toContain('Cerrado');
  });
});
