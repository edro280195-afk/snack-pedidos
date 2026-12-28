import { TestBed } from '@angular/core/testing';
import { StockAlert } from 'shared';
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
  options: { alerts?: readonly StockAlert[]; role?: 'counter' | 'kitchen'; path?: string } = {},
): Promise<ShopHost> {
  const { alerts = [CUPS], role = 'counter', path } = options;
  const host = await ShopHost.open({ state: { stockAlerts: alerts }, role, path });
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
