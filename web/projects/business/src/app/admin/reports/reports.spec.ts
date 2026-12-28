import { Report, ReportView } from '../../api/types';
import { AppHost, manager, me, person } from '../../testing/app-host';
import { MemorySafe } from '../../testing/memory-safe';
import { NodeDatabases } from '../../testing/node-database';
import { moveDate, rangeOf, readDate, readPeriod } from './periods';
import { inOrder } from './report-texts';

const PATH = '/api/admin/reports/summary';
const EMPTY: Report = {
  orders: 0,
  sales: 0,
  addedItems: 0,
  addedSales: 0,
  typicalWaitMinutes: null,
  collected: { cash: 0, card: 0, transfer: 0 },
  days: [],
  hours: [],
  products: [],
  movements: [],
  cancelsByReason: [],
  cancelsByPerson: [],
  supplies: [],
  staff: [],
  offlineMinutes: 0,
};
const NIGHT: Report = {
  ...EMPTY,
  orders: 29,
  sales: 1710,
  addedItems: 2,
  addedSales: 70,
  typicalWaitMinutes: 9.4,
  collected: { cash: 1105, card: 350, transfer: 255 },
  days: [
    {
      id: 'corte-28',
      labelDate: '2026-12-28',
      sequence: 1,
      openedAt: '2026-12-28T23:55:00Z',
      openedBy: 'Ana',
      closedAt: '2026-12-29T07:00:00Z',
      closedBy: 'Caro',
      orders: 29,
      sales: 1710,
      collected: { cash: 1105, card: 350, transfer: 255 },
      expected: 2305,
      counted: 2295,
      differenceReason: 'Faltó cambio',
    },
  ],
  hours: [
    { hour: 0, orders: 2 },
    { hour: 21, orders: 13 },
    { hour: 23, orders: 5 },
  ],
  products: ['Elote', 'Papas', 'Esquite', 'Agua', 'Nachos', 'Chamoyada'].map((name, index) => ({
    productId: name,
    name,
    units: 12 - index,
    sales: 600 - index * 50,
  })),
  movements: [{ kind: 'out', reason: 'Hielo', times: 2, amount: 60 }],
  cancelsByReason: [{ name: 'Error', orders: 1, items: 2, wasted: 1, wastedAmount: 50 }],
  cancelsByPerson: [{ name: null, orders: 1, items: 2, wasted: 1, wastedAmount: 50 }],
  supplies: [
    { supplyId: 'vasos', name: 'Vasos', unit: 'piece', used: 26.5, counted: 28.5 },
    { supplyId: 'crema', name: 'Crema', unit: 'milliliter', used: 1500, counted: null },
  ],
  staff: [{ staffMemberId: 'caro', name: 'Caro', shifts: 1, minutes: 240, incomplete: 1 }],
  offlineMinutes: 12,
};
const VIEW: ReportView = {
  from: '2026-12-28',
  to: '2026-12-28',
  latest: '2026-12-28',
  first: '2026-12-01',
  trial: null,
  isPractice: false,
  report: NIGHT,
  noticesSent: 1,
  noticesFailed: 2,
};

async function open(
  query = '',
  view = VIEW,
  current = me({ person: manager() }),
): Promise<AppHost> {
  const app = await AppHost.open(`/administrar/reportes${query}`, current);
  await app.answer('GET', PATH, view);
  return app;
}

describe('Reportes', () => {
  it('abre en el último día que se vendió y lo dice todo con palabras', async () => {
    const app = await open();

    expect(app.text).toContain('Lunes 28 dic');
    expect(app.text).toMatch(/Venta\s*\$1,710/);
    expect(app.text).toMatch(/Espera típica\s*9 min/);
    expect(app.text).toMatch(/De lo que agregaron después\s*\$70/);
    expect(app.text).toMatch(/Efectivo\s*\$1,105/);
    expect(app.text).toMatch(/Total\s*\$1,710/);
    expect(app.text).toMatch(/29 pedidos · \$1,710\s*Faltó cambio\s*Faltó \$10/);
    expect(app.text).toMatch(/Hielo\s*Salió · 2 veces\s*−\$60/);
    expect(app.text).toMatch(/Error\s*1 pedido · 2 productos\s*1 ya hecho, \$50/);
    expect(app.text).toContain('Sin nombre');
    expect(app.text).toMatch(/Vasos\s*27 piezas\s*29 piezas/);
    expect(app.text).toMatch(/Crema\s*1\.5 L\s*Sin contar/);
    expect(app.text).toMatch(/Caro\s*1 asistencia · Falta una salida\s*4 h/);
    expect(app.text).toMatch(/1 aviso llegó a tus clientes\s*2 no llegaron/);
    expect(app.text).toMatch(/Sin internet\s*12 min/);
  });

  it('lee la noche de corrido y dice cuál fue la hora más cargada', async () => {
    const app = await open();
    const hours = Array.from(
      app.page.querySelectorAll('app-bar-table')[1].querySelectorAll('tbody tr'),
      (row) => row.textContent.replace(/\s+/g, ' ').trim(),
    );

    expect(hours).toEqual(['9 p.m.13', '10 p.m.0', '11 p.m.5', '12 a.m.2']);
    expect(app.text).toContain('Más pedidos a las 9 p.m.');
  });

  it('enseña los 5 más vendidos, y todos con un toque', async () => {
    const app = await open();
    expect(app.text).not.toContain('Chamoyada');

    await app.click('Ver los 6');

    expect(app.text).toContain('Chamoyada');
  });

  it('cambia de periodo sin perder el día, y no deja ir a donde no hay nada', async () => {
    const app = await open();
    expect(app.page.querySelector('.tabs')?.textContent).not.toContain('Tu prueba');
    expect(app.control('Siguiente').hasAttribute('disabled')).toBe(true);

    await app.click('Semana');
    await app.answer('GET', `${PATH}?from=2026-12-28&to=2027-01-03`, VIEW);
    expect(app.path).toBe('/administrar/reportes?periodo=semana&fecha=2026-12-28');
    expect(app.text).toContain('28 dic al 3 ene');

    await app.click('Anterior');
    // Lo que ya se veía sigue ahí mientras llega lo nuevo.
    expect(app.text).toMatch(/Venta\s*\$1,710/);
    await app.answer('GET', `${PATH}?from=2026-12-21&to=2026-12-27`, { ...VIEW, report: EMPTY });
    expect(app.text).toContain('No hubo ventas');

    await app.click('Mes');
    await app.answer('GET', `${PATH}?from=2026-12-01&to=2026-12-31`, VIEW);
    expect(app.text).toContain('Diciembre 2026');
    expect(app.control('Anterior').hasAttribute('disabled')).toBe(true);
  });

  it('abre toda la prueba aunque llegue directo a ella', async () => {
    const trial = { from: '2026-12-20', to: '2027-01-04' };
    const app = await open('?periodo=prueba', { ...VIEW, trial });
    await app.answer('GET', `${PATH}?from=2026-12-20&to=2027-01-04`, { ...VIEW, ...trial, trial });

    expect(app.text).toContain('20 dic al 4 ene');
    expect(app.page.querySelector('.tabs .active')?.textContent).toContain('Tu prueba');
  });

  it('mientras practica, el dueño sabe por qué está vacío', async () => {
    const practicing = { ...VIEW, first: null, isPractice: true, report: EMPTY };
    const app = await open('', practicing, me({ person: person() }));

    expect(app.text).toContain('en práctica no cuenta');
    expect(app.control('Ver mi plan').getAttribute('href')).toBe('/administrar/ajustes/plan');
  });

  it('descarga lo que se está viendo con un nombre que se entiende', async () => {
    const saved: string[] = [];
    URL.createObjectURL = () => 'blob:reporte';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
    const app = await open();
    app.control('Entradas y salidas').click();
    const file = new Blob(['Día,Motivo']);
    await app.answer('GET', '/api/admin/reports/movements?from=2026-12-28&to=2026-12-28', file);

    expect(saved).toEqual(['entradas-y-salidas-2026-12-28.csv']);
    vi.restoreAllMocks();
  });

  it('en la app instalada dice dónde se descarga', async () => {
    const tablet = { safe: new MemorySafe(), databases: new NodeDatabases() };
    const app = await AppHost.open('/administrar/reportes', me({ person: manager() }), tablet);
    await app.answer('GET', PATH, VIEW);

    expect(app.text).toContain('Entra desde el navegador');
    expect(() => app.control('Pedidos')).toThrow();
  });
});

describe('Periodos', () => {
  it('la semana va de lunes a domingo y el mes completo', () => {
    expect(rangeOf('semana', '2027-01-03', null)).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(rangeOf('mes', '2028-02-15', null)).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(moveDate('mes', '2026-12-31', -1)).toBe('2026-11-01');
    expect(moveDate('semana', '2026-12-28', 1)).toBe('2027-01-04');
  });

  it('una dirección mal escrita abre el último día', () => {
    expect(readPeriod('siglo')).toBe('dia');
    expect(readDate('2026-13-45')).toBeNull();
  });

  it('un negocio de día también se lee en orden', () => {
    const hours = inOrder([
      { hour: 9, orders: 1 },
      { hour: 11, orders: 4 },
    ]);

    expect(hours.map(({ hour }) => hour)).toEqual([9, 10, 11]);
    expect(inOrder([{ hour: 20, orders: 3 }])).toEqual([{ hour: 20, orders: 3 }]);
    expect(inOrder([])).toEqual([]);
  });
});
