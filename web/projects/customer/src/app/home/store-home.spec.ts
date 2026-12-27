import { CustomerHost } from '../testing/customer-host';

/** El navegador ya le quitó la diagonal que va antes de los datos. */
const ICON = '/elotes-luna?pedido=enlace-12&enlace=codigo';

describe('Icono en la pantalla de inicio', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('la primera vez se une con la página de Safari y abre el pedido', async () => {
    const host = await CustomerHost.open(ICON, (it) => {
      it.answers.set('GET /elotes-luna/latest', { status: 200, body: { token: 'enlace-12' } });
    });

    expect(host.callsTo('POST', '/visitor')).toEqual([{ code: 'codigo' }]);
    expect(host.url).toBe('/elotes-luna/p/enlace-12');
  });

  it('después abre el pedido más reciente y no repite el código', async () => {
    localStorage.setItem('enlace-usado', 'codigo');
    const host = await CustomerHost.open(ICON, (it) => {
      it.answers.set('GET /elotes-luna/latest', { status: 200, body: { token: 'enlace-20' } });
    });

    expect(host.callsTo('POST', '/visitor')).toEqual([]);
    expect(host.url).toBe('/elotes-luna/p/enlace-20');
  });

  it('si el código ya no sirve, abre el pedido con el que se guardó', async () => {
    const host = await CustomerHost.open(ICON, (it) => {
      it.answers.set('POST /elotes-luna/visitor', { status: 404, body: null });
      it.answers.set('GET /elotes-luna/latest', { status: 404, body: null });
    });
    expect(host.url).toBe('/elotes-luna/p/enlace-12');
  });

  it('sin ningún pedido pide escanear el QR', async () => {
    const host = await CustomerHost.open('/elotes-luna', (it) => {
      it.answers.set('GET /elotes-luna/latest', { status: 404, body: null });
    });
    expect(host.text).toContain('Escanea el QR de tu pedido');
  });
});
