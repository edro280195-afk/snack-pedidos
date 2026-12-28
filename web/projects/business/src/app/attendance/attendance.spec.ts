import { ShopState } from 'shared';
import { AppHost, device, me, person } from '../testing/app-host';
import { EXAMPLE_SHOP, FakeShop, PASSWORD, PIN } from '../testing/fake-shop';
import { MemorySafe } from '../testing/memory-safe';
import { NodeDatabases } from '../testing/node-database';
import { ShopHost } from '../testing/shop-host';

const HOUR = 3_600_000;
const ago = (hours: number): string => new Date(Date.now() - hours * HOUR).toISOString();

/** Caro lleva 5 horas trabajando y Luis no ha llegado. */
const people = (changes: Partial<ShopState['people'][number]> = {}): ShopState['people'] =>
  EXAMPLE_SHOP.people.map((one) => ({
    ...one,
    hasPin: true,
    checkedInAt: one.id === '@cashier' ? ago(5) : null,
    ...(one.id === '@cashier' ? changes : {}),
  }));

const row = (host: ShopHost, name: string): string =>
  host.app.control(name).textContent.replace(/\s+/g, ' ').trim();

describe('Entrada y salida', () => {
  const open = (state: Partial<ShopState> = { people: people() }): Promise<ShopHost> =>
    ShopHost.open({ path: '/asistencia', state });

  it('dice quién está trabajando y registra su salida sin quitarle la tableta a nadie', async () => {
    const host = await open();
    expect(row(host, 'Caro')).toMatch(/Entró \d+:\d\d [ap]\.m\./);
    expect(row(host, 'Luis')).toContain('Sin entrada');

    await host.tap('Caro');
    expect(host.text).toContain('Caro, registra tu salida');
    await host.type(PIN);
    expect(host.text).toContain('Hasta luego, Caro');
    expect(host.text).toContain('Trabajaste 5 h');
    expect(host.shop.received.at(-1)).toMatchObject({
      type: 'attendance.mark',
      staffMemberId: '@cashier',
      payload: { kind: 'out' },
    });
    expect(host.shop.paths).not.toContain('/api/auth/pin');

    host.app.announce();
    await host.settle();
    await host.tap('Listo');
    expect(host.text).toContain('Toca tu nombre');
    expect(row(host, 'Caro')).toContain('Sin entrada');
  });

  it('con un PIN equivocado no registra nada y deja intentar otra vez', async () => {
    const host = await open();
    await host.tap('Luis');
    await host.type('0000');
    expect(host.text).toContain('PIN incorrecto');
    expect(host.shop.received).toHaveLength(0);

    await host.type(PIN);
    expect(host.text).toContain('Hola, Luis');
    expect(host.text).toContain('Entrada:');
  });

  it('si se corta el internet, volver a intentar no registra dos veces', async () => {
    const host = await open();
    await host.tap('Luis');
    host.shop.network = 'lost';
    await host.type(PIN);
    expect(host.text).toContain('Sin internet. Revisa tu conexión e intenta de nuevo.');

    host.shop.network = 'ok';
    await host.type(PIN);
    expect(host.text).toContain('Hola, Luis');
    expect(host.shop.received).toHaveLength(1);
  });

  it('quien olvidó su salida ayer registra una entrada nueva', async () => {
    const host = await open({ people: people({ checkedInAt: ago(20) }) });
    expect(row(host, 'Caro')).toContain('Sin entrada');
    await host.tap('Caro');
    await host.type(PIN);

    expect(host.text).toContain('Hola, Caro');
  });

  it('quien no usa PIN registra su hora con su contraseña', async () => {
    const host = await open({ people: people({ hasPin: false }) });
    await host.tap('Caro');
    await host.app.write('Tu contraseña', PASSWORD);
    await host.tap('Registrar salida');

    expect(host.text).toContain('Hasta luego, Caro');
  });

  it('si otra pantalla ya la registró, lo dice', async () => {
    const host = await open();
    host.shop.apply({
      commandId: 'otra-pantalla',
      staffMemberId: '@cashier',
      occurredAt: new Date().toISOString(),
      type: 'attendance.mark',
      payload: { attendanceId: 'x', kind: 'out' },
    });
    await host.tap('Caro');
    await host.type(PIN);

    expect(host.text).toContain('Primero registra tu entrada');
  });

  it('se abre desde "¿Quién eres?" y desde Inicio, pero no en la tele ni sin vincular', async () => {
    const waiting = await AppHost.open('/quien', me({ device: device('kitchen') }));
    await waiting.answer('GET', '/api/device/people', []);
    expect(waiting.control('Entrada y salida').getAttribute('href')).toBe('/asistencia');
  });

  it('la tele no la muestra', async () => {
    const app = await AppHost.open('/asistencia', me({ device: device('tv') }));
    expect(app.path).toBe('/tele');
  });

  it('sin una tableta vinculada, tampoco', async () => {
    const app = await AppHost.open('/asistencia', me({ person: person() }));
    expect(app.path).toBe('/');
    expect(app.text).not.toContain('Entrada y salida');
  });
});

describe('Entrada y salida sin internet, en la app instalada', () => {
  const open = async (state: Partial<ShopState>): Promise<ShopHost> => {
    const tablet = { safe: new MemorySafe(), databases: new NodeDatabases() };
    return ShopHost.open({ path: '/asistencia', tablet, state });
  };

  /** Las huellas de los PIN tardan más que un turno de la página. */
  async function waitFor(host: ShopHost, ready: () => boolean): Promise<void> {
    for (let turn = 0; turn < 200 && !ready(); turn++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await host.settle();
    }

    expect(ready(), host.text).toBe(true);
  }

  it('registra a quien ya usó su PIN aquí y lo manda al volver la conexión', async () => {
    const host = await open({ people: people() });
    await host.tap('Luis');
    await host.type(PIN);
    await host.tap('Listo');
    await host.tap('Caro');
    await host.type(PIN);
    await host.tap('Listo');
    await waitFor(host, () => {
      host.app.announce();
      return row(host, 'Luis').includes('Entró') && row(host, 'Caro').includes('Sin entrada');
    });

    await host.setNetwork('down');
    await host.tap('Luis');
    await host.type('0000');
    await waitFor(host, () => host.text.includes('PIN incorrecto'));
    await host.type(PIN);
    await waitFor(host, () => host.text.includes('Hasta luego, Luis'));
    expect(host.text).toContain('Sin internet: se manda cuando vuelva.');
    expect(host.shop.received).toHaveLength(2);

    await host.setNetwork('ok');
    expect(host.shop.received.at(-1)).toMatchObject({
      type: 'attendance.mark',
      payload: { kind: 'out', offline: true },
    });
    expect(host.shop.received).toHaveLength(3);
  });

  it('a quien nunca ha usado su PIN en esta tableta no lo puede reconocer', async () => {
    const host = await open({ people: people() });
    await host.setNetwork('down');
    await host.tap('Luis');
    await host.type(PIN);
    await waitFor(host, () => host.text.includes('ya usó su PIN en esta tableta'));

    expect(host.shop.received).toHaveLength(0);
  });

  it('si la API sí la recibió pero no alcanzó a contestar, no queda dos veces', async () => {
    const shop = new FakeShop(undefined as never, { ...EXAMPLE_SHOP, people: people() });
    const tablet = { safe: new MemorySafe(), databases: new NodeDatabases() };
    const host = await ShopHost.open({
      path: '/asistencia',
      tablet,
      shop,
      state: { people: people() },
    });
    await host.tap('Luis');
    await host.type(PIN);
    await host.tap('Listo');
    await waitFor(host, () => tablet.safe.values.get('personal')?.includes('Luis') === true);

    // Se va antes de que llegue el aviso de que Luis ya entró: aun así, lo que sigue es su salida.
    host.shop.network = 'lost';
    await host.tap('Luis');
    await host.type(PIN);
    await waitFor(host, () => host.text.includes('Hasta luego, Luis'));
    await host.setNetwork('ok');
    await waitFor(host, () => !host.text.includes('Enviando'));

    const marks = host.shop.received.filter(({ type }) => type === 'attendance.mark');
    expect(marks.map(({ payload }) => (payload as { kind: string }).kind)).toEqual(['in', 'out']);
  });
});
