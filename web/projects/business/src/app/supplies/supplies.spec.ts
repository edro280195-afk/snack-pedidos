import { TestBed } from '@angular/core/testing';
import { ShopState, StockAlert } from 'shared';
import { SupplyShelf } from '../api/types';
import { EXAMPLE_SHOP, PIN } from '../testing/fake-shop';
import { ShopHost } from '../testing/shop-host';
import { Notices } from '../ui/notices';

const [PRODUCT] = EXAMPLE_SHOP.catalog.products;

const CUPS: StockAlert = {
  id: 'aviso-vasos',
  supplyId: 'vasos',
  name: 'Vaso grande',
  unit: 'piece',
  purchaseUnitName: 'paquete',
  purchaseUnitQuantity: 50,
  level: 'low',
  estimated: 8,
  reserved: 3,
  productIds: [],
};

const SHELF: SupplyShelf = {
  supplies: [
    {
      id: 'vasos',
      name: 'Vaso grande',
      unit: 'piece',
      purchaseUnitName: 'paquete',
      purchaseUnitQuantity: 50,
      estimated: 8,
    },
    {
      id: 'queso',
      name: 'Queso',
      unit: 'gram',
      purchaseUnitName: 'bolsa',
      purchaseUnitQuantity: 5000,
      estimated: 7500,
    },
    {
      id: 'crema',
      name: 'Crema',
      unit: 'milliliter',
      purchaseUnitName: null,
      purchaseUnitQuantity: null,
      estimated: 900,
    },
  ],
  suppliers: [
    { id: 'beto', name: 'Don Beto', supplies: [{ supplyId: 'queso', lastPrice: 420 }] },
    { id: 'sol', name: 'Plásticos Sol', supplies: [{ supplyId: 'vasos', lastPrice: null }] },
  ],
  shoppingList: [{ supplyId: 'queso', supplierId: 'beto', quantity: 10_000 }],
};

/** El aviso corto que se ve al terminar. */
const notice = (): string | undefined => TestBed.inject(Notices).notice()?.message;

async function open(
  options: {
    alerts?: readonly StockAlert[];
    role?: 'counter' | 'kitchen';
    path?: string;
    suppliers?: ShopState['suppliers'];
    pendingPurchases?: ShopState['pendingPurchases'];
  } = {},
): Promise<ShopHost> {
  const { alerts = [CUPS], role = 'counter', path } = options;
  const { suppliers = EXAMPLE_SHOP.suppliers, pendingPurchases = [] } = options;
  const host = await ShopHost.open({
    state: { stockAlerts: alerts, suppliers, pendingPurchases },
    role,
    path,
  });
  host.shop.shelf = SHELF;
  if (role === 'counter') {
    await host.openDay(10);
  }

  return host;
}

describe('Insumos en el mostrador y la cocina', () => {
  it('el mostrador avisa y pregunta si es cierto', async () => {
    const host = await open();

    await host.tap('Insumos 1');

    expect(host.text).toContain('Quedan unas 8 piezas. ¿Es cierto?');
    expect(host.text).toContain('Los pedidos pendientes usarán 3 piezas.');
    expect(host.text).not.toContain('¿Marcar agotado?');
  });

  it('sin avisos, el mostrador no enseña el botón', async () => {
    const host = await open({ alerts: [] });

    expect(host.app.page.querySelector('header')?.textContent).not.toContain('Insumos');
  });

  it('la cocina puede contar aunque no haya avisos', async () => {
    const host = await open({ alerts: [], role: 'kitchen' });

    await host.tap('Insumos', 'Crema');
    await host.type('1.5');
    await host.tap('Guardar');

    expect(host.shop.stockCalls).toEqual([
      { path: '/api/admin/supplies/crema/count', body: { quantity: 1500 } },
    ]);
    expect(notice()).toBe('Crema: 1.5 L');
  });

  it('"Sí, comprar" lo manda a la lista y quita la pregunta', async () => {
    const host = await open();

    await host.tap('Insumos 1', 'Sí, comprar');

    expect(host.shop.stockCalls).toEqual([
      { path: '/api/admin/stock-alerts/aviso-vasos/resolve', body: { answer: 'buy' } },
    ]);
    expect(notice()).toBe('Está en la lista de compras');
    expect(host.text).not.toContain('¿Es cierto?');
  });

  it('"Después" solo lo pospone', async () => {
    const host = await open();

    await host.tap('Insumos 1', 'Después');

    expect(host.shop.stockCalls.at(0)?.body).toEqual({ answer: 'later' });
  });

  it('se cuenta en bolsas y dice cuánto es', async () => {
    const host = await open();

    await host.tap('Insumos 1', 'Queso');
    await host.type('2.5');
    expect(host.text).toContain('Son 12.5 kg');
    await host.tap('Guardar');

    expect(host.shop.stockCalls.at(0)?.body).toEqual({ quantity: 12_500 });
  });

  it('lo que ya se escribió se conserva al cambiar de medida', async () => {
    const host = await open();

    await host.tap('Insumos 1', 'Contar');
    await host.type('2');
    await host.tap('Paquetes', 'Guardar');

    expect(host.shop.stockCalls.at(0)?.body).toEqual({ quantity: 100 });
  });

  it('si después de contar sigue siendo poco, ofrece comprarlo', async () => {
    const host = await open();
    host.shop.counted = { level: 'low', alertId: 'aviso-vasos', onShoppingList: false };

    await host.tap('Insumos 1', 'Contar');
    await host.type('6');
    await host.tap('Guardar');
    expect(host.text).toContain('Sigue siendo poco. ¿Lo agregas a la lista de compras?');
    await host.tap('Agregar a la lista');

    expect(host.shop.stockCalls.at(-1)).toEqual({
      path: '/api/admin/stock-alerts/aviso-vasos/resolve',
      body: { answer: 'buy' },
    });
  });

  it('cuando se acaba sugiere marcar agotado, pero nunca lo marca solo', async () => {
    const out: StockAlert = {
      ...CUPS,
      level: 'out',
      estimated: -2,
      reserved: 0,
      productIds: [PRODUCT.id],
    };
    const host = await open({ alerts: [out], role: 'kitchen' });
    const changes = (): readonly unknown[] =>
      host.shop.received.filter(({ type }) => type === 'product.setAvailable');

    await host.tap('Insumos');
    expect(host.text).toContain('Parece que ya no hay. ¿Es cierto?');
    expect(host.text).toContain('¿Marcar agotado?');
    expect(changes()).toHaveLength(0);

    const suggestion = host.app.page.querySelector<HTMLButtonElement>('.sold-out button');
    expect(suggestion?.textContent.trim()).toBe(PRODUCT.name);
    suggestion?.click();
    await host.settle();

    expect(changes()).toHaveLength(1);
    expect(host.text).not.toContain('¿Marcar agotado?');
  });

  it('sin internet no se puede contar', async () => {
    const host = await open({ role: 'kitchen' });

    await host.setNetwork('down');
    await host.tap('Insumos');

    expect(host.text).toContain('Se cuentan con internet.');
  });
});

describe('Una compra pagada con la caja', () => {
  it('se registra tocando y la salida de efectivo sale sola', async () => {
    const host = await open({ path: '/mostrador/caja' });

    await host.tap('Registrar compra');
    // Lo de la lista ya trae proveedor, cantidad y el precio de la última vez.
    await host.tap('Queso');
    expect(host.text).toContain('Son 10 kg');
    await host.tap('Siguiente');
    expect(host.text).toContain('2 bolsas. Último precio: $420 por bolsa');
    await host.tap('Agregar', 'Vaso grande');
    await host.type('3');
    await host.tap('Siguiente');
    await host.type('90.5');
    await host.tap('Agregar', 'Pagar con la caja $930.50');
    expect(host.text).toContain('Compra a Don Beto');
    await host.type(PIN);

    const sent = host.shop.received.find(({ type }) => type === 'cash.move');
    expect(sent?.payload).toMatchObject({
      kind: 'out',
      amount: 930.5,
      reason: 'Compra a Don Beto',
      purchase: {
        supplierId: 'beto',
        lines: [
          { supplyId: 'queso', quantity: 10_000, price: 840 },
          { supplyId: 'vasos', quantity: 150, price: 90.5 },
        ],
      },
    });
    expect(notice()).toBe('Compra guardada: $930.50');
    expect(host.shop.state.day?.movements?.at(-1)).toMatchObject({ kind: 'out', amount: 930.5 });
  });

  it('un renglón se puede corregir o quitar antes de pagar', async () => {
    const host = await open({ path: '/mostrador/caja' });

    await host.tap('Registrar compra', 'Otro lugar', 'Queso', 'Siguiente');
    expect(host.isDisabled('Agregar')).toBe(true);
    await host.type('800');
    await host.tap('Agregar');
    expect(host.isDisabled('Pagar con la caja $800')).toBe(false);
    await host.tap('Queso', 'Quitar de la compra');

    expect(host.isDisabled('Pagar con la caja $0')).toBe(true);
  });

  it('sin internet no se registra', async () => {
    const host = await open({ path: '/mostrador/caja' });

    await host.setNetwork('down');

    expect(host.isDisabled('Registrar compra')).toBe(true);
  });
});

const SUPPLIERS: ShopState['suppliers'] = [
  { id: 'beto', name: 'Don Beto', kind: 'visits' },
  { id: 'club', name: 'City Club', kind: 'store' },
];

/** Abre Caja con proveedores y saca dinero para lo que se diga. */
async function take(amount: string, ...taps: readonly string[]): Promise<ShopHost> {
  const host = await open({ path: '/mostrador/caja', suppliers: SUPPLIERS });
  await host.tap('Sacar dinero');
  await host.type(amount);
  await host.tap(...taps);
  await host.type(PIN);
  return host;
}

/** Anota queso por lo que haya costado, con la cantidad que ya estaba en la lista. */
async function buyCheese(host: ShopHost, price: string): Promise<void> {
  await host.tap('Queso', 'Siguiente');
  await host.type(price);
  await host.tap('Agregar', `Compraste $${price}`);
}

const lastSent = (host: ShopHost): unknown => host.shop.received.at(-1)?.payload;

describe('Sacar dinero para comprar', () => {
  it('"Solo fue un pago" dice a quién y no deja nada pendiente', async () => {
    const host = await take(
      '200',
      'Pago a proveedor',
      'Seguir con $200',
      'Don Beto',
      'Solo fue un pago',
    );

    expect(lastSent(host)).toMatchObject({
      reason: 'Pago a Don Beto',
      amount: 200,
      supplierId: 'beto',
    });
    expect(host.shop.state.pendingPurchases).toHaveLength(0);
    expect(host.text).not.toContain('Falta anotar');
  });

  it('pregunta a quién antes de seguir, y al regresar no se pierde nada', async () => {
    const host = await open({ path: '/mostrador/caja', suppliers: SUPPLIERS });
    await host.tap('Sacar dinero');
    await host.type('80');
    await host.tap('Hielo o insumos', 'Seguir con $80');
    expect(host.isDisabled('Solo fue un pago')).toBe(true);

    await host.tap('Otro', 'Solo fue un pago', 'Regresar', 'Regresar');
    expect(host.isDisabled('Seguir con $80')).toBe(false);
    await host.tap('Seguir con $80', 'City Club', 'Sí, después lo anoto');

    expect(host.text).toContain('Compra en City Club');
  });

  it('lo que se deja para después se queda a la vista hasta anotarlo', async () => {
    const host = await take(
      '840',
      'Hielo o insumos',
      'Seguir con $840',
      'Don Beto',
      'Sí, después lo anoto',
    );
    expect(host.text).toContain('Falta anotar');
    expect(host.text).toContain('Salieron $840');

    await host.tap('Anotar', 'Anotar qué compraste', 'Queso', 'Siguiente', 'Agregar');
    await host.tap('Compraste $840');

    expect(lastSent(host)).toMatchObject({
      purchase: { supplierId: 'beto', lines: [{ supplyId: 'queso', price: 840 }] },
      adjustment: undefined,
    });
    expect(notice()).toBe('Compra guardada: $840');
    expect(host.text).not.toContain('Falta anotar');
    expect(host.shop.state.day?.movements).toHaveLength(1);
  });

  it('se puede anotar en el momento, sin volver a sacar dinero', async () => {
    const host = await take(
      '840',
      'Pago a proveedor',
      'Seguir con $840',
      'Don Beto',
      'Anotar qué llegó',
    );

    expect(host.text).toContain('¿Dónde compraste?');
    await host.tap('Queso', 'Siguiente', 'Agregar', 'Compraste $840');

    expect(host.shop.state.pendingPurchases).toHaveLength(0);
    expect(host.shop.state.day?.movements).toHaveLength(1);
  });

  it('al regresar de la tienda, el cambio entra a la caja', async () => {
    const host = await take(
      '1000',
      'Para ir a comprar',
      'Seguir con $1,000',
      'City Club',
      'Sacar $1,000',
    );
    expect(host.text).toContain('Para comprar en City Club');

    await host.tap('Anotar', 'Anotar qué compraste');
    await buyCheese(host, '870');
    expect(host.text).toContain('Sobraron $130');
    await host.tap('Ya están en la caja');

    expect(lastSent(host)).toMatchObject({
      adjustment: { reason: 'Sobrante de City Club', amount: 130 },
    });
    expect(notice()).toBe('Compra guardada: $870. Regresaron $130 a la caja');
    expect(host.shop.state.day?.movements?.map(({ kind, amount }) => [kind, amount])).toEqual([
      ['out', 1000],
      ['in', 130],
    ]);
  });

  it('si costó más, lo que faltó sale de la caja con PIN o se pagó aparte', async () => {
    const host = await take(
      '500',
      'Hielo o insumos',
      'Seguir con $500',
      'Don Beto',
      'Sí, después lo anoto',
    );
    await host.tap('Anotar', 'Anotar qué compraste');
    await buyCheese(host, '560');
    expect(host.text).toContain('Faltaron $60');

    await host.tap('Salieron de la caja');
    expect(host.text).toContain('Sacas otros $60');
    await host.tap('Regresar');
    expect(host.text).toContain('Faltaron $60');
    await host.tap('Salieron de la caja');
    await host.type(PIN);

    expect(lastSent(host)).toMatchObject({
      adjustment: { reason: 'Faltó para Don Beto', amount: 60 },
    });
    expect(host.shop.state.day?.movements).toHaveLength(2);
  });

  it('si no se compró nada, todo regresa', async () => {
    const host = await take('300', 'Para ir a comprar', 'Seguir con $300', 'Otro', 'Sacar $300');

    await host.tap('Anotar', 'No se compró nada');

    expect(lastSent(host)).toMatchObject({
      purchase: undefined,
      adjustment: { reason: 'Sobrante de la compra', amount: 300 },
    });
    expect(host.text).not.toContain('Falta anotar');
  });

  it('si la dueña ya anotó la compra, aquí solo se recibe lo que sobró', async () => {
    const pendingPurchases: ShopState['pendingPurchases'] = [
      {
        movementId: 'salida',
        supplierId: 'club',
        reason: 'Para comprar en City Club',
        left: 130,
        isBought: true,
        staffMemberId: '@owner',
        createdAt: '2026-12-01T18:00:00Z',
      },
    ];
    const host = await open({ path: '/mostrador/caja', suppliers: SUPPLIERS, pendingPurchases });
    expect(host.text).toContain('Falta que regresen $130');
    expect(host.text).toContain('1 dic');

    await host.tap('Recibir');
    expect(host.text).not.toContain('Anotar qué compraste');
    await host.tap('Ya están en la caja');

    expect(lastSent(host)).toMatchObject({
      movementId: 'salida',
      adjustment: { reason: 'Sobrante de City Club', amount: 130 },
    });
  });

  it('sin proveedores en la lista, para ir a comprar no pregunta de más', async () => {
    const host = await open({ path: '/mostrador/caja', suppliers: [] });
    await host.tap('Sacar dinero');
    await host.type('300');
    await host.tap('Para ir a comprar', 'Sacar $300');
    expect(host.text).toContain('Al regresar anotas qué compraste y cuánto sobró');
    await host.type(PIN);

    expect(host.text).toContain('Falta anotar');
  });

  it('el corte lo recuerda, pero no se detiene', async () => {
    const host = await take(
      '500',
      'Hielo o insumos',
      'Seguir con $500',
      'Don Beto',
      'Sí, después lo anoto',
    );

    await host.tap('Hacer corte');
    expect(host.text).toContain('Falta anotar 1 compra');
    await host.type(PIN);

    expect(host.text).toContain('Cuenta el efectivo');
  });
});
