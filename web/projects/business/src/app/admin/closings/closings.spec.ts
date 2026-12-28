import { ClosingDetail, ClosingMonth, ClosingSummary } from '../../api/types';
import { AppHost, manager, me, person } from '../../testing/app-host';

const OWNER = me({ person: person() });

const CLOSED: ClosingSummary = {
  id: 'corte-26',
  labelDate: '2026-12-26',
  sequence: 1,
  isPractice: false,
  openedAt: '2026-12-26T23:00:00Z',
  openedBy: 'Ana',
  closedAt: '2026-12-27T07:30:00Z',
  closedBy: 'Caro',
  collected: 1250,
  difference: -35,
};
const DECEMBER: ClosingMonth = {
  open: null,
  month: '2026-12',
  previousMonth: '2026-10',
  nextMonth: null,
  closings: [CLOSED, { ...CLOSED, id: 'corte-25', labelDate: '2026-12-25', difference: 0 }],
};
const DETAIL: ClosingDetail = {
  id: 'corte-26',
  labelDate: '2026-12-26',
  sequence: 1,
  isPractice: false,
  opened: { at: CLOSED.openedAt, person: 'Ana', device: 'Mostrador', signedIn: true },
  openingCash: 500,
  closed: { at: '2026-12-27T07:30:00Z', person: 'Caro', device: 'Mostrador 2', signedIn: true },
  result: {
    methods: [
      { method: 'cash', expected: 700, counted: 665 },
      { method: 'card', expected: 50.5, counted: 50.5 },
      { method: 'transfer', expected: 0, counted: 0 },
    ],
    differenceReason: 'Se nos cayó un billete',
    leftForNext: 300,
  },
  counts: [
    { kind: 'closing', attempt: 2, total: 665, lines: [{ denomination: 200, quantity: 3 }] },
  ],
  movements: [
    {
      id: 'mov',
      kind: 'out',
      reason: 'Hielo',
      amount: 30,
      person: 'Beto',
      device: 'Mostrador 2',
      signedIn: false,
      createdAt: '2026-12-27T01:00:00Z',
    },
  ],
  byPerson: [
    { id: 'beto', name: 'Beto', payments: 2, cash: 200, card: 50.5, transfer: 0, refunded: 0 },
  ],
  byDevice: [
    { id: 'm2', name: 'Mostrador 2', payments: 2, cash: 200, card: 50.5, transfer: 0, refunded: 0 },
  ],
  payments: [
    {
      id: 'pago',
      folio: 12,
      folioLetter: null,
      orderDate: null,
      customerName: 'Lupita',
      kind: 'payment',
      method: 'cash',
      amount: 200,
      tendered: 500,
      changeGiven: 300,
      person: 'Beto',
      device: 'Mostrador 2',
      signedIn: true,
      voidedAt: null,
      createdAt: '2026-12-27T00:15:00Z',
    },
  ],
  prices: [],
};

describe('Cortes', () => {
  it('dice qué se cobró a otro precio que el del menú, y quién', async () => {
    const app = await AppHost.open('/administrar/cortes/corte-26', OWNER);
    await app.answer('GET', '/api/admin/closings/corte-26', {
      ...DETAIL,
      prices: [
        {
          id: 'renglon',
          folio: 9,
          folioLetter: null,
          customerName: 'Lupita',
          productName: 'Elote en vaso',
          charged: 45,
          menuPrice: 55,
          person: 'Beto',
          device: 'Mostrador 2',
          createdAt: '2026-12-27T00:15:00Z',
        },
      ],
    });

    expect(app.text).toContain('Precios distintos al menú');
    expect(app.text).toContain('Elote en vaso');
    expect(app.text).toContain('$45');
    expect(app.text).toContain('$55');
  });

  it('si todo se cobró al precio del menú, no lo menciona', async () => {
    const app = await AppHost.open('/administrar/cortes/corte-26', OWNER);
    await app.answer('GET', '/api/admin/closings/corte-26', DETAIL);

    expect(app.text).not.toContain('Precios distintos');
  });

  it('dice quién abrió, quién cerró, cuánto se cobró y si cuadró', async () => {
    const app = await AppHost.open('/administrar/cortes', OWNER);
    await app.answer('GET', '/api/admin/closings', DECEMBER);

    expect(app.text).toContain('Diciembre 2026');
    expect(app.text).toContain('Sábado 26 dic');
    expect(app.text).toMatch(/Abrió Ana, 5:00\sp\.m\. · Cerró Caro, 1:30\sa\.m\./);
    expect(app.text).toContain('Faltó $35');
    expect(app.text).toContain('Cuadra exacto');
    expect(app.control('Siguiente').hasAttribute('disabled')).toBe(true);
  });

  it('pasa directo al mes anterior que sí tiene cortes y lo recuerda en la dirección', async () => {
    const app = await AppHost.open('/administrar/cortes', OWNER);
    await app.answer('GET', '/api/admin/closings', DECEMBER);
    await app.click('Octubre 2026');
    await app.answer('GET', '/api/admin/closings?month=2026-10', {
      ...DECEMBER,
      month: '2026-10',
      previousMonth: null,
      nextMonth: '2026-12',
      closings: [],
    });

    expect(app.path).toBe('/administrar/cortes?mes=2026-10');
    expect(app.text).toContain('Octubre 2026');
  });

  it('el día abierto aparece arriba, sin decir si cuadra', async () => {
    const app = await AppHost.open('/administrar/cortes', OWNER);
    const open = { ...CLOSED, id: 'hoy', closedAt: null, closedBy: null, difference: null };
    await app.answer('GET', '/api/admin/closings', { ...DECEMBER, open, closings: [] });

    expect(app.page.querySelector('.open-day')?.textContent).toContain('Abierto ahora');
    expect(app.text).not.toContain('Faltó');
  });

  it('sin cortes todavía, dice qué va a pasar aquí', async () => {
    const app = await AppHost.open('/administrar/cortes', OWNER);
    await app.answer('GET', '/api/admin/closings', {
      open: null,
      month: null,
      previousMonth: null,
      nextMonth: null,
      closings: [],
    });

    expect(app.text).toContain('Aún no hay cortes');
  });

  it('un corte abierto muestra cada peso con su nombre y su tableta', async () => {
    const app = await AppHost.open('/administrar/cortes/corte-26', me({ person: manager() }));
    await app.answer('GET', '/api/admin/closings/corte-26', DETAIL);

    expect(app.text).toContain('Abrió Ana');
    expect(app.text).toContain('Cerró Caro');
    expect(app.text).toMatch(/Efectivo\s*\$700\s*\$665\s*Faltó \$35/);
    expect(app.text).toMatch(/Tarjeta\s*\$50\.50\s*\$50\.50\s*Cuadra exacto/);
    expect(app.text).toContain('Se nos cayó un billete');
    expect(app.text).toMatch(/12 Lupita\s*\$200\s*Pagó con \$500, cambio \$300/);
    expect(app.text).toContain('Al cerrar, segundo conteo');
    expect(app.page.querySelectorAll('.tag.attention')).toHaveLength(1);
  });

  it('lo vendido sin internet que llegó tarde lleva la fecha en que se vendió', async () => {
    const app = await AppHost.open('/administrar/cortes/corte-26', me({ person: manager() }));
    const [payment] = DETAIL.payments;
    const late = { ...payment, id: 'tarde', createdAt: '2026-12-26T05:40:00Z' };
    await app.answer('GET', '/api/admin/closings/corte-26', {
      ...DETAIL,
      payments: [late, payment],
    });

    const [first, second] = Array.from(app.page.querySelectorAll('td:first-child')).filter((cell) =>
      /[ap]\.m\./.test(cell.textContent),
    );
    expect(first.textContent).toMatch(/^25 dic, 11:40\sp\.m\.$/);
    expect(second.textContent).not.toContain('dic');
  });

  it('con el día abierto no adelanta lo que debe haber', async () => {
    const app = await AppHost.open('/administrar/cortes/corte-26', OWNER);
    await app.answer('GET', '/api/admin/closings/corte-26', {
      ...DETAIL,
      closed: null,
      result: null,
      counts: [],
    });

    expect(app.text).toContain('Sigue abierto');
    expect(app.text).toContain('Lo esperado se ve al hacer el corte');
    expect(app.text).not.toContain('Debía haber');
  });

  it('si no existe, lo dice', async () => {
    const app = await AppHost.open('/administrar/cortes/ajeno', OWNER);
    const message = 'No encontramos ese corte';
    await app.reject('GET', '/api/admin/closings/ajeno', 404, 'not_found', message);

    expect(app.text).toContain(message);
  });

  it('el encargado solo ve en el menú lo que puede usar', async () => {
    const app = await AppHost.open('/administrar/cortes', me({ person: manager() }));

    expect(app.page.querySelector('nav')?.textContent).toContain('Cortes');
    expect(app.page.querySelector('nav')?.textContent).not.toContain('Ajustes');
  });
});
