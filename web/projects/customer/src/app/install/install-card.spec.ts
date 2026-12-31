import { Phone } from '../notices/phone';
import { CustomerHost } from '../testing/customer-host';

const URL = '/elotes-luna/p/enlace-12';
const ANDROID: Phone = { way: 'ready', isApple: false, isAndroid: true };
const IPHONE: Phone = { way: 'needs-home', isApple: true, isAndroid: false };

/** Lo que manda Chrome cuando la página ya se puede guardar. */
function offerInstall(): ReturnType<typeof vi.fn> {
  const prompt = vi.fn(() => Promise.resolve({ outcome: 'accepted' }));
  dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt }));
  return prompt;
}

const manifest = (): string | undefined =>
  document.head.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href;

describe('Guardar Antojo Listo en el celular', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.querySelector('link[rel="manifest"]')?.remove();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('en Android sale cuando Chrome lo permite, y abre su ventana', async () => {
    const host = await CustomerHost.open(URL, undefined, () => ANDROID);
    expect(manifest()).toBeUndefined(); // Le basta el fijo, que ya viene en la página.
    expect(host.text).not.toContain('en tu celular');

    const prompt = offerInstall();
    await host.settle();
    expect(host.text).toContain('Guarda Antojo Listo en tu celular');
    await host.tap('Guardar');
    expect(prompt).toHaveBeenCalledOnce();
    expect(host.text).not.toContain('Guarda Antojo Listo en tu celular');
  });

  it('en iPhone enseña los pasos y hasta entonces gasta el código', async () => {
    const host = await CustomerHost.open(URL, undefined, () => IPHONE);
    expect(manifest()).toBeUndefined();
    expect(host.callsTo('POST', '/install')).toEqual([]);

    await host.tap('Guardar');
    expect(host.text).toContain('1. Toca Compartir');
    expect(host.text).toContain('2. Elige Agregar a inicio');
    expect(host.text).not.toContain('3. Abre el icono nuevo');
    expect(host.callsTo('POST', '/install')).toHaveLength(1);
    expect(manifest()).toContain('/elotes-luna/manifest?order=enlace-12');
  });

  it('"Ahora no" se respeta en todas las tiendas y en la portada', async () => {
    const host = await CustomerHost.open(URL, undefined, () => IPHONE);
    await host.tap('Ahora no');
    expect(host.text).not.toContain('Guarda Antojo Listo');

    await host.visit(URL);
    expect(host.text).not.toContain('Guarda Antojo Listo');
    await host.visit('/papas-sol/p/enlace-40');
    expect(host.text).not.toContain('en tu celular');
    await host.visit('/');
    expect(host.text).not.toContain('en tu celular');
  });

  it('también se ofrece en la portada, con el icono fijo', async () => {
    localStorage.setItem(
      'zona',
      JSON.stringify({ name: 'Centro', latitude: 25.67, longitude: -100.31 }),
    );
    const host = await CustomerHost.open('/', undefined, () => IPHONE);
    await host.tap('Guardar');
    expect(host.text).toContain('2. Elige Agregar a inicio');
    expect(host.callsTo('POST', '/install')).toEqual([]);
    expect(manifest()).toBeUndefined();
  });

  it('dentro de Instagram no se ofrece, porque ahí no se puede', async () => {
    const inside = await CustomerHost.open(URL, undefined, () => ({
      ...IPHONE,
      way: 'inside-app',
    }));
    expect(inside.text).not.toContain('en tu celular');
  });

  it('abierta desde su icono no se vuelve a ofrecer', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const host = await CustomerHost.open(URL, undefined, () => IPHONE);
    expect(host.text).not.toContain('en tu celular');
  });
});
