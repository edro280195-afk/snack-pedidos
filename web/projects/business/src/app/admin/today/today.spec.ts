import { PersonWorking, TodayDay, TodayView } from '../../api/types';
import { AppHost, manager, me, person } from '../../testing/app-host';

const PATH = '/api/admin/today';
const DAY: TodayDay = {
  id: 'dia-26',
  labelDate: '2026-12-26',
  sequence: 1,
  isPractice: false,
  openedAt: '2026-12-26T23:00:00Z',
  openedBy: 'Ana',
  closedAt: null,
  orders: 18,
  sales: 1090,
  collected: { cash: 700, card: 250.5, transfer: 50 },
  pending: 89.5,
  preparing: 3,
  ready: 2,
};
const BETO: PersonWorking = {
  id: 'beto',
  name: 'Beto',
  color: 'agua',
  role: 'cashier',
  since: '2026-12-26T23:05:00Z',
};
const VIEW: TodayView = { day: DAY, stockAlerts: [], working: [BETO] };

async function open(view: TodayView, current = me({ person: person() })): Promise<AppHost> {
  const app = await AppHost.open('/administrar', current);
  await app.answer('GET', PATH, view);
  return app;
}

const comeBack = async (app: AppHost): Promise<void> => {
  document.dispatchEvent(new Event('visibilitychange'));
  await app.settle();
};

describe('Hoy', () => {
  it('es lo primero de Administración y dice cómo va el día', async () => {
    const app = await open(VIEW);

    expect(app.path).toBe('/administrar/hoy');
    expect(app.text).toContain('Caja abierta');
    expect(app.text).toMatch(/Sábado 26 dic\. Abrió Ana, 5:00\sp\.m\./);
    expect(app.text).toMatch(/Venta\s*\$1,090/);
    expect(app.text).toMatch(/Cobrado\s*\$1,000\.50/);
    expect(app.text).toMatch(/Por cobrar\s*\$89\.50/);
    expect(app.text).toMatch(/Preparando\s*3\s*Listos\s*2/);
    expect(app.text).toMatch(/Beto Desde las 5:05\sp\.m\./);
    expect(app.text).toContain('Nada por revisar');
  });

  it('con la caja cerrada enseña el último día y lleva a su corte', async () => {
    const closed = { ...DAY, closedAt: '2026-12-27T07:30:00Z', pending: 0, preparing: 0, ready: 0 };
    const app = await open({ day: closed, stockAlerts: [], working: [] });

    expect(app.text).toMatch(
      /Caja cerrada\s*Último día: Sábado 26 dic\. Se cerró a las 1:30\sa\.m\./,
    );
    expect(app.text).not.toContain('Preparando');
    expect(app.text).not.toContain('Por cobrar');
    expect(app.text).toContain('Nadie ha registrado su entrada');
    expect(app.control('Ver el corte').getAttribute('href')).toBe('/administrar/cortes/dia-26');
  });

  it('dice qué insumos hay que revisar', async () => {
    const alert = {
      id: 'aviso',
      supplyId: 'vasos',
      name: 'Vasos',
      level: 'low' as const,
      unit: 'piece' as const,
      purchaseUnitName: null,
      purchaseUnitQuantity: null,
      estimated: 8,
      reserved: 0,
      productIds: [],
    };
    const app = await open(
      { ...VIEW, stockAlerts: [alert, { ...alert, id: 'otro', name: 'Crema', level: 'out' }] },
      me({ person: manager() }),
    );

    expect(app.text).toMatch(/Vasos\s*Queda poco/);
    expect(app.text).toMatch(/Crema\s*Se acabó/);
    expect(app.control('Revisar insumos').getAttribute('href')).toBe('/administrar/insumos');
  });

  it('un negocio que no ha abierto caja sabe qué sigue', async () => {
    const app = await open({ day: null, stockAlerts: [], working: [] });

    expect(app.text).toContain('Aún no hay ventas');
  });

  it('se actualiza al regresar, y si no hay internet conserva lo último', async () => {
    const app = await open(VIEW);
    await comeBack(app);
    await app.answer('GET', PATH, { ...VIEW, day: { ...DAY, orders: 19 } });
    expect(app.text).toMatch(/Pedidos\s*19/);

    await comeBack(app);
    app.fail('GET', PATH);
    await app.settle();

    expect(app.text).toMatch(/Pedidos\s*19/);
    expect(app.text).toContain('Sin conexión');
  });
});
