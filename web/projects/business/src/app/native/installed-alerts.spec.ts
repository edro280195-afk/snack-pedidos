import { Pickup, SalesDay } from 'shared';
import { vi } from 'vitest';
import { FakeAlerts } from '../testing/fake-alerts';
import { FakeAudio } from '../testing/fake-audio';
import { MemorySafe } from '../testing/memory-safe';
import { NodeDatabases } from '../testing/node-database';
import { ShopHost } from '../testing/shop-host';

const inMinutes = (minutes: number): string =>
  new Date(Date.now() + minutes * 60_000).toISOString();

const LUIS: Pickup = {
  id: 'de-luis',
  customerName: 'Luis',
  phone: '8991234567',
  collected: 0,
  total: 95,
  createdAt: inMinutes(-1),
  expiresAt: inMinutes(4),
  publicToken: 'enlace-de-luis',
  items: [],
};

const DAY: SalesDay = {
  id: 'dia-abierto',
  labelDate: '2026-12-31',
  sequence: 1,
  openedAt: inMinutes(-60),
  openedBy: '@owner',
  openingCash: 500,
  isPractice: false,
  movements: [],
};

describe('Avisos con la pantalla apagada', () => {
  let alerts: FakeAlerts;

  beforeEach(() => {
    localStorage.clear();
    alerts = new FakeAlerts();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const open = (
    options: {
      pickups?: readonly Pickup[];
      role?: 'counter' | 'kitchen';
      takesPickups?: boolean;
    } = {},
  ): Promise<ShopHost> =>
    ShopHost.open({
      role: options.role,
      state: { day: DAY, pickups: options.pickups ?? [], orders: [] },
      takesPickups: options.takesPickups,
      tablet: { safe: new MemorySafe(), databases: new NodeDatabases(), alerts },
    });

  const hide = (hidden: boolean): void => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(hidden ? 'hidden' : 'visible');
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('le dice al servidor a dónde llamar, y no lo repite si no cambió', async () => {
    const host = await open();
    expect(host.shop.alertCalls).toEqual(['direccion-1']);
    expect(alerts.following).not.toBeNull();

    hide(false);
    await host.settle();
    expect(host.shop.alertCalls).toEqual(['direccion-1']);

    alerts.renew('direccion-2');
    await host.settle();
    expect(host.shop.alertCalls).toEqual(['direccion-1', 'direccion-2']);
  });

  it('si no tenía internet, lo dice en cuanto vuelve', async () => {
    const host = await open();
    await host.setNetwork('down');
    alerts.renew('direccion-2');
    await host.settle();
    expect(host.shop.alertCalls).toEqual(['direccion-1']);
    await host.setNetwork('ok');
    await host.settle();
    expect(host.shop.alertCalls).toEqual(['direccion-1', 'direccion-2']);
  });

  it('con la app sin ver suena solo la tableta, y al verla sigue la app', async () => {
    FakeAudio.install({ blocked: false });
    const host = await open();
    hide(true);
    const { state } = host.shop;
    host.shop.state = { ...state, revision: state.revision + 1, pickups: [LUIS] };
    alerts.ringing = true;
    host.app.announce();
    await host.settle();
    expect(host.text).toContain('Luis pidió por la app');
    expect(FakeAudio.notes).toBe(0);
    expect(alerts.ringing).toBe(true);

    hide(false);
    await host.settle();
    expect(FakeAudio.notes).toBeGreaterThan(0);
    expect(alerts.ringing).toBe(false);
  });

  it('al tocar el aviso se abre ese pedido, y si lo cierran no se abre otra vez', async () => {
    const host = await open({ pickups: [LUIS] });
    expect(host.text).not.toContain('899');
    alerts.open('de-luis');
    await host.settle();
    expect(host.text).toMatch(/899/);
    await host.tap('Cerrar');
    await host.settle();
    expect(host.text).not.toMatch(/899/);
  });

  it('al prenderse la tableta no se calla hasta que la app tenga el pedido', async () => {
    FakeAudio.install({ blocked: false });
    const host = await open();
    hide(true);
    await host.settle();
    alerts.ringing = true;
    host.shop.network = 'down';
    hide(false);
    await host.settle();
    expect(alerts.ringing).toBe(true);

    const { state } = host.shop;
    host.shop.state = { ...state, revision: state.revision + 1, pickups: [LUIS] };
    await host.setNetwork('ok');
    await host.settle();
    expect(host.text).toContain('Luis pidió por la app');
    expect(alerts.ringing).toBe(false);
  });

  it('un aviso de algo que ya se contestó no abre nada', async () => {
    const host = await open({ pickups: [LUIS] });
    alerts.open('de-ana');
    await host.settle();
    expect(host.text).not.toMatch(/899/);
  });

  it('si Android no deja avisar lo dice en Mostrador, y se arregla con un toque', async () => {
    alerts.allowed = false;
    const host = await open();
    expect(host.text).toContain('Con la pantalla apagada no te vamos a avisar');
    expect(host.shop.alertCalls).toEqual([null]);
    await host.tap('Activar avisos');
    expect(host.shop.alertCalls).toEqual([null, 'direccion-1']);
    expect(host.text).not.toContain('Con la pantalla apagada');
  });

  it('"Ahora no" lo quita por ese día de venta', async () => {
    alerts.allowed = false;
    const host = await open();
    await host.tap('Ahora no');
    expect(host.text).not.toContain('Con la pantalla apagada');
  });

  it('a quien no recibe pedidos por la app no se le pide nada', async () => {
    alerts.allowed = false;
    const host = await open({ takesPickups: false });
    expect(host.shop.alertCalls).toEqual([null]);
    expect(host.text).not.toContain('Con la pantalla apagada');
  });

  it('Cocina no registra nada: solo Mostrador contesta', async () => {
    const host = await open({ role: 'kitchen' });
    expect(host.shop.alertCalls).toEqual([]);
    expect(alerts.following).toBeNull();
  });

  it('sin los servicios de Google todo sigue igual', async () => {
    alerts.supported = false;
    const host = await open({ pickups: [LUIS] });
    expect(host.shop.alertCalls).toEqual([]);
    expect(host.text).toContain('Luis pidió por la app');
  });
});
