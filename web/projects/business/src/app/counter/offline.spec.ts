import { TestBed } from '@angular/core/testing';
import { ShopStore } from '../shop/shop-store';
import { Tablet } from '../testing/app-host';
import { EXAMPLE_SHOP, PIN } from '../testing/fake-shop';
import { MemorySafe } from '../testing/memory-safe';
import { NodeDatabases } from '../testing/node-database';
import { ShopHost } from '../testing/shop-host';

const DAY = {
  id: 'dia',
  labelDate: '2026-12-26',
  sequence: 1,
  openedAt: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
  openedBy: '@owner',
  isPractice: false,
  openingCash: 500,
  movements: [],
};

describe('Mostrador sin internet, con la app instalada', () => {
  let tablet: Tablet;

  beforeEach(() => {
    localStorage.clear();
    tablet = { safe: new MemorySafe(), databases: new NodeDatabases() };
  });

  afterEach(() => {
    TestBed.inject(ShopStore).stop();
  });

  const enterWithPin = async (host: ShopHost, name: string, pin = PIN): Promise<void> => {
    await host.tap(name);
    await host.type(pin);
    await host.waitFor(() => host.app.path !== '/quien');
  };

  it('abre caja, vende con cambio y enseña la cocina en la misma tableta', async () => {
    const host = await ShopHost.open({ tablet });
    host.shop.kitchenSeenAt = new Date().toISOString();
    await host.setNetwork('ok');
    await host.setNetwork('down');
    expect(host.text).toContain('Sin internet. Sigue vendiendo. Cocina no recibe pedidos.');

    await host.openDay(3);
    await host.tap('Papas', 'Cobrar', '$50', 'Enviar a cocina');
    expect(host.text).toMatch(/Pedido \S+ guardado/);
    expect(host.text).toContain('Dale $10 de cambio');
    expect(host.shop.received).toHaveLength(0);

    await host.showPass();
    expect(host.text).toContain('Se abre cuando vuelva el internet');
    await host.nextOrder();
    await host.tap('Ver cocina aquí');
    expect(host.app.path).toBe('/mostrador/cocina');
    expect(host.text).toContain('Solo ves los pedidos de esta tableta');
    expect(host.text).toContain('1 en fila');
    // Recién movida la lista, un toque no cuenta.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await host.tap('Papas');
    expect(host.text).toContain('Todo listo');
    await host.tap('Mostrador');
    expect(host.app.path).toBe('/mostrador');

    await host.setNetwork('ok');
    expect(host.shop.received.map((command) => command.type)).toEqual([
      'day.open',
      'order.create',
      'item.setDone',
    ]);
    expect(host.shop.received[0].payload).toMatchObject({ offline: true, openingCash: 300 });
    expect(host.text).not.toContain('Sin internet');
  });

  it('sin internet marca y entrega desde Abiertos, aunque haya pantalla de cocina', async () => {
    const host = await ShopHost.open({ tablet, state: { day: DAY } });
    host.shop.kitchenSeenAt = new Date().toISOString();
    await host.setNetwork('ok');
    await host.tap('Papas', 'Cobrar', 'Exacto', 'Enviar a cocina');
    await host.nextOrder();
    await host.tap('Abiertos');
    const buttons = (): (string | undefined)[] =>
      [...document.querySelectorAll('app-order-card .button')].map((button) =>
        button.textContent.trim(),
      );
    expect(buttons()).toEqual([]);

    await host.setNetwork('down');
    expect(buttons()).toEqual(['Ya está listo']);
    await host.tap('Ya está listo', 'Entregar');
    expect(host.text).toContain('Nada pendiente');
  });

  it('con otro mostrador, el número lleva su letra y el corte espera', async () => {
    const host = await ShopHost.open({ tablet, state: { day: DAY } });
    host.shop.otherCounters = [
      { id: 'otra', name: 'Mostrador 2', seenAt: new Date().toISOString() },
    ];
    await host.setNetwork('ok');
    await host.setNetwork('down');
    await host.tap('Papas', 'Cobrar', 'Paga al recoger');
    expect(host.app.page.querySelector('.number')?.textContent).toBe('A1');

    await host.nextOrder();
    await host.tap('Caja', 'Hacer corte');
    expect(host.text).toContain('El corte espera al internet');
    expect(host.text).toContain('Falta saber qué vendió Mostrador 2');
    await host.tap('Seguir vendiendo');
    expect(host.app.path).toBe('/mostrador');
  });

  it('siendo el único mostrador, sin internet también hace el corte', async () => {
    const host = await ShopHost.open({ tablet, state: { day: { ...DAY, openingCash: 300 } } });
    await host.tap('Caja', 'Hacer corte');
    await host.type(PIN);
    await host.waitFor(() => host.text.includes('Paso 1'));
    await host.setNetwork('down');
    await host.count({ 100: 3 });
    await host.tap('Seguir', 'Nadie pagó con tarjeta', 'Sí, $0', 'Seguir', 'Cerrar el día');
    expect(host.text).toContain('Día cerrado');

    await host.setNetwork('ok');
    expect(host.shop.received.at(-1)).toMatchObject({
      type: 'day.close',
      payload: { offline: true },
    });
    expect(host.shop.state.day).toBeNull();
  });

  it('saca dinero para comprar sin internet y lo anota al volver, sin sacarlo dos veces', async () => {
    const host = await ShopHost.open({ tablet, state: { day: DAY } });
    // Usa su PIN una vez con internet, para que la tableta lo conozca.
    await host.tap('Caja', 'Hacer corte');
    await host.type(PIN);
    await host.waitFor(() => host.text.includes('Paso 1'));
    await host.tap('Atrás', 'Volver a Caja');

    await host.setNetwork('down');
    await host.tap('Sacar dinero');
    await host.type('200');
    await host.tap('Pago a proveedor', 'Seguir con $200', 'Otro');
    expect(host.isDisabled('Anotar qué llegó')).toBe(true);
    await host.tap('Sí, después lo anoto');
    await host.type(PIN);
    await host.waitFor(() => host.text.includes('Falta anotar'));
    await host.tap('Anotar');
    expect(host.isDisabled('Anotar qué compraste')).toBe(true);
    await host.tap('No se compró nada');
    expect(host.text).not.toContain('Falta anotar');
    expect(host.shop.received).toHaveLength(0);

    await host.setNetwork('ok');
    expect(host.shop.received.map((command) => command.type)).toEqual(['cash.move', 'cash.settle']);
    expect(host.shop.state.day?.movements?.map(({ kind, amount }) => [kind, amount])).toEqual([
      ['out', 200],
      ['in', 200],
    ]);
  });

  it('avisa antes del corte si otro mostrador lleva rato sin señal', async () => {
    const host = await ShopHost.open({ tablet, state: { day: DAY } });
    host.shop.otherCounters = [
      { id: 'otra', name: 'Mostrador 2', seenAt: new Date(Date.now() - 40 * 60_000).toISOString() },
    ];
    await host.setNetwork('ok');
    await host.tap('Caja', 'Hacer corte');
    expect(host.text).toContain('Mostrador 2 sin conexión. Puede tener ventas sin enviar.');
  });

  it('cambia de persona sin internet y, al volver, le pide su PIN sin sacarla', async () => {
    // Las dos ya habían usado su PIN en esta tableta.
    const people = EXAMPLE_SHOP.people.map((person) => ({
      ...person,
      hasPin: person.role !== 'kitchen',
    }));
    const host = await ShopHost.open({ tablet, state: { day: DAY, people } });
    host.shop.signedIn = '@owner';
    for (const name of ['Caro', 'Ana']) {
      await host.tap('Cambiar persona');
      expect(host.app.path).toBe('/quien');
      await enterWithPin(host, name);
      await host.waitFor(() => tablet.safe.values.get('personal')?.includes(name) === true);
    }

    await host.setNetwork('down');
    await host.tap('Cambiar persona');
    expect(host.text).toContain('Sin internet. Entra quien ya usó su PIN aquí.');
    expect(host.text).not.toContain('Luis');
    await enterWithPin(host, 'Caro');
    expect(host.app.path).toBe('/mostrador');
    await host.tap('Papas', 'Cobrar', 'Paga al recoger');
    await host.nextOrder();
    expect(host.shop.signedIn).toBe('@owner');

    await host.setNetwork('ok');
    await host.settle();
    expect(host.shop.received.at(-1)).toMatchObject({
      type: 'order.create',
      staffMemberId: '@cashier',
    });
    expect(host.shop.signedIn).toBeNull();
    expect(host.app.path).toBe('/mostrador');
    expect(host.text).toContain('Volvió el internet.');

    await host.tap('Pon tu PIN');
    await host.type(PIN);
    await host.waitFor(() => host.shop.signedIn === '@cashier');
    expect(host.text).not.toContain('Volvió el internet.');
    expect(host.text).toContain('Caro');
  });

  it('se reinicia sin internet y sigue la misma persona con sus pedidos', async () => {
    const before = await ShopHost.open({ tablet, state: { day: DAY } });
    await before.setNetwork('down');
    await before.tap('Papas', 'Cobrar', 'Paga al recoger');
    await before.nextOrder();
    TestBed.inject(ShopStore).stop();
    TestBed.resetTestingModule();

    const after = await ShopHost.open({
      tablet: { ...tablet, offline: true },
      shop: before.shop,
    });
    expect(after.app.path).toBe('/mostrador');
    await after.tap('Abiertos');
    expect(after.text).toContain('Papas');
    expect(after.shop.received).toHaveLength(0);

    after.shop.signedIn = '@owner';
    await after.setNetwork('ok');
    expect(after.shop.received).toHaveLength(1);
    expect(after.text).not.toContain('Volvió el internet.');
  });

  it('lo que no se pudo guardar se revisa: se vuelve a enviar o se descarta', async () => {
    const host = await ShopHost.open({ tablet, state: { day: DAY } });
    await host.setNetwork('down');
    await host.tap('Papas', 'Cobrar', 'Paga al recoger');
    await host.nextOrder();
    const { day } = host.shop.state;
    host.shop.state = { ...host.shop.state, day: null, revision: 90 };
    await host.setNetwork('ok');

    expect(host.text).toContain('1 cambio no se guardó');
    await host.tap('Revisar');
    expect(host.text).toContain('Pedido 1');
    expect(host.text).toContain('1 producto por $40');
    expect(host.text).toContain('Primero abre la caja');
    await host.tap('Volver a enviar');
    expect(host.shop.state.orders).toHaveLength(0);

    host.shop.state = { ...host.shop.state, day, revision: 91 };
    host.app.announce();
    await host.settle();
    await host.tap('Volver a enviar');
    expect(host.shop.state.orders).toHaveLength(1);
    expect(host.text).toContain('Ya no hay nada por revisar.');
  });

  it('descartar pide confirmarlo', async () => {
    const host = await ShopHost.open({ tablet, state: { day: DAY } });
    await host.setNetwork('down');
    await host.tap('Papas', 'Cobrar', 'Exacto', 'Enviar a cocina');
    await host.nextOrder();
    host.shop.state = { ...host.shop.state, day: null, revision: 90 };
    await host.setNetwork('ok');

    await host.tap('Revisar', 'Descartar');
    expect(host.text).toContain('Este dinero no saldrá en el corte.');
    await host.tap('No');
    expect(TestBed.inject(ShopStore).refused()).toHaveLength(1);
    await host.tap('Descartar', 'Sí, descartar');
    expect(TestBed.inject(ShopStore).refused()).toHaveLength(0);
  });

  it('manda sus credenciales en encabezados y olvida las que le piden', async () => {
    await tablet.safe.write('X-Device-Token', 'equipo');
    await tablet.safe.write('X-Session-Token', 'vieja');
    const host = await ShopHost.open({ tablet, state: { day: DAY } });
    host.app.announce();
    await host.app.settle();
    const [call] = host.app.http.match((request) => request.url.includes('/changes'));
    expect(call.request.withCredentials).toBe(false);
    expect(call.request.headers.get('X-Device-Token')).toBe('equipo');
    expect(call.request.headers.get('X-Session-Token')).toBe('vieja');

    call.flush(
      { ...host.shop.state, serverTime: new Date().toISOString() },
      { headers: { 'X-Session-Token': '-', 'X-Device-Token': 'renovada' } },
    );
    await host.settle();
    expect(tablet.safe.read('X-Session-Token')).toBeNull();
    expect(tablet.safe.read('X-Device-Token')).toBe('renovada');
  });
});
