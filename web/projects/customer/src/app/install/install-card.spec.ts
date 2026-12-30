import { Phone } from '../notices/phone';
import { CustomerHost } from '../testing/customer-host';

const URL = '/elotes-luna/p/enlace-12';
const ANDROID: Phone = { way: 'ready', isApple: false, delaysNotices: true };
const IPHONE: Phone = { way: 'needs-home', isApple: true, delaysNotices: false };

/** Lo que manda Chrome cuando la página ya se puede guardar. */
function offerInstall(): ReturnType<typeof vi.fn> {
  const prompt = vi.fn(() => Promise.resolve({ outcome: 'accepted' }));
  dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt }));
  return prompt;
}

const manifest = (): string | undefined =>
  document.head.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.href;

describe('Guardar la tienda en el celular', () => {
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
    expect(manifest()).toBe(
      'https://api.ejemplo.test/api/public/elotes-luna/manifest?order=enlace-12',
    );
    expect(host.text).not.toContain('en tu celular');

    const prompt = offerInstall();
    await host.settle();
    expect(host.text).toContain('Guarda Elotes Luna en tu celular');
    await host.tap('Guardar');
    expect(prompt).toHaveBeenCalledOnce();
    expect(host.text).not.toContain('Guarda Elotes Luna en tu celular');
  });

  it('el manifiesto entra a la página ya completo, o Chrome no lo toma en cuenta', async () => {
    const added: (string | null)[] = [];
    const append = vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
      added.push(...nodes.map((node) => (node as Element).getAttribute('href')));
    });
    await CustomerHost.open(URL, undefined, () => ANDROID);
    append.mockRestore();
    expect(added).toContain(
      'https://api.ejemplo.test/api/public/elotes-luna/manifest?order=enlace-12',
    );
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

  it('"Ahora no" se respeta en esa tienda y no en las demás', async () => {
    const host = await CustomerHost.open(URL, undefined, () => IPHONE);
    await host.tap('Ahora no');
    expect(host.text).not.toContain('Guarda Elotes Luna');

    await host.visit(URL);
    expect(host.text).not.toContain('Guarda Elotes Luna');
    await host.visit('/papas-sol/p/enlace-40');
    expect(host.text).toContain('en tu celular');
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
