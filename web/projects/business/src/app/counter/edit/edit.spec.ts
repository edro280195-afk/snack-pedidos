import { TestBed } from '@angular/core/testing';
import { Order } from 'shared';
import { vi } from 'vitest';
import { Change } from '../../shop/shop-store';
import { EXAMPLE_SHOP, PIN } from '../../testing/fake-shop';
import { useNarrowScreen } from '../../testing/narrow-screen';
import { ShopHost } from '../../testing/shop-host';
import { Notices } from '../../ui/notices';

const DAY: Change = { type: 'day.open', payload: { salesDayId: 'dia', openingCash: 500 } };

/** Un elote chico ($55) y unas papas ($40), pagados. */
const PAID: readonly Change[] = [
  DAY,
  {
    type: 'order.create',
    payload: {
      orderId: 'pedido',
      salesDayId: 'dia',
      folio: 43,
      publicToken: 'enlace',
      customerName: 'Ana',
      items: [
        { itemId: 'elote', productId: '@corn', optionIds: ['@small'], unitPrice: 55 },
        { itemId: 'papas', productId: '@chips', optionIds: [], unitPrice: 40 },
      ],
    },
  },
  {
    type: 'payment.add',
    payload: {
      orderId: 'pedido',
      paymentId: 'pago',
      kind: 'payment',
      method: 'cash',
      amount: 95,
      tendered: 100,
      verified: true,
    },
  },
];

const done = (itemId: string): Change => ({
  type: 'item.setDone',
  payload: { orderId: 'pedido', itemId, done: true },
});

async function openEdit(...more: readonly Change[]): Promise<ShopHost> {
  const host = await ShopHost.open();
  await host.fromCounter(...PAID, ...more);
  await host.tap('Abiertos', 'Ver pedido', 'Editar');
  return host;
}

const orderOf = (host: ShopHost): Order => host.shop.state.orders[0];

/** Un producto del pedido, no el del menú que se llama igual. */
async function tapLine(host: ShopHost, name: string, place = '.ticket'): Promise<void> {
  const line = Array.from(host.app.page.querySelectorAll<HTMLButtonElement>(`${place} .line`)).find(
    (one) => one.textContent.includes(name),
  );
  line?.click();
  await host.settle();
}

async function takeOff(host: ShopHost, name: string): Promise<void> {
  host.app.page.querySelector<HTMLButtonElement>(`[aria-label="Quitar ${name}"]`)?.click();
  await host.settle();
}

const told = (): string | undefined => TestBed.inject(Notices).notice()?.message;

describe('Editar un pedido enviado', () => {
  it('cambia un producto, agrega otro y no se entrega sin cobrar la diferencia', async () => {
    const host = await openEdit();
    expect(host.text).toContain('Editando el 43 de Ana');
    expect(host.isDisabled('Guardar')).toBe(true);

    await tapLine(host, 'Elote en vaso');
    await host.tap('Grande', 'Listo', 'Agua fresca');
    expect(host.text).toContain('Cambió');
    expect(host.text).toContain('Agregado');
    await host.tap('Guardar');
    expect(host.text).toContain('Cobra $40.50 más');
    expect(host.text).toContain('Antes: Chico. Ahora: Grande');
    await host.tap('Guardar sin cobrar');

    const [corn, , water] = orderOf(host).items;
    expect(corn).toMatchObject({ previousSummary: 'Chico', unitPrice: 75 });
    expect(water).toMatchObject({ productName: 'Agua fresca', addedLater: true });
    expect(host.text).toContain('Debe $40.50');

    await host.fromCounter(done('elote'), done('papas'), done(water.id));
    expect(host.text).toContain('Cobrar y entregar');
    await host.tap('Cobrar y entregar', '$50', 'Cobrar y entregar');
    expect(orderOf(host)).toMatchObject({ status: 'delivered', balance: 0 });
  });

  it('cobra la diferencia al guardar y dice el cambio', async () => {
    const host = await openEdit();
    await host.tap('Agua fresca', 'Guardar', '$50', 'Cobrar y guardar');

    expect(orderOf(host)).toMatchObject({ total: 115.5, balance: 0 });
    expect(TestBed.inject(Notices).notice()?.message).toBe(
      'Pedido 43 guardado. Dale $29.50 de cambio',
    );
    expect(host.app.path).toBe('/mostrador/abiertos');
  });

  it('al quitar algo pagado sigue devolver el dinero', async () => {
    const host = await openEdit();
    await takeOff(host, 'Papas preparadas');
    expect(host.text).toContain('Se quita');
    await host.tap('Guardar');
    expect(host.text).toContain('Devuelve $40');
    await host.tap('Guardar y devolver', 'Efectivo');
    await host.type(PIN);

    expect(orderOf(host)).toMatchObject({ total: 55, balance: 0 });
    expect(host.app.path).toBe('/mostrador/abiertos');
  });

  it('sin permiso para devolver, dice quién puede', async () => {
    const people = EXAMPLE_SHOP.people.map((one) =>
      one.id === '@cashier' ? { ...one, permissions: ['sell', 'edit_orders'] as const } : one,
    );
    const host = await ShopHost.open({ staffId: '@cashier', state: { people } });
    await host.fromCounter(...PAID);
    await host.tap('Abiertos', 'Ver pedido', 'Editar');
    await takeOff(host, 'Papas preparadas');
    await host.tap('Guardar');
    expect(host.text).toContain('El dinero lo devuelve Ana o Luis, desde Abiertos.');

    await host.tap('Guardar');
    expect(orderOf(host).balance).toBe(-40);
  });

  it('lo hecho ya no se cambia, y quitarlo pide el motivo', async () => {
    const host = await openEdit(done('elote'));
    expect(host.text).toContain('Hecho');
    await tapLine(host, 'Elote en vaso');
    expect(host.app.page.querySelector('app-product-sheet')).toBeNull();

    await takeOff(host, 'Elote en vaso');
    expect(host.text).toContain('Ya está hecho. ¿Por qué se quita?');
    expect(host.isDisabled('Quitar')).toBe(true);
    await host.tap('Salió mal', 'Quitar', 'Guardar', 'Guardar sin devolver');

    expect(orderOf(host).items[0].cancelReason).toBe('Salió mal');
  });

  it('si cocina lo hizo mientras se editaba, ya no se cambia', async () => {
    const host = await openEdit();
    await tapLine(host, 'Elote en vaso');
    await host.tap('Grande', 'Listo');
    expect(host.text).toContain('Cambió');

    await host.fromCounter(done('elote'));
    expect(host.text).not.toContain('Cambió');
    expect(host.text).toContain('Hecho');
    expect(host.isDisabled('Guardar')).toBe(true);
    expect(told()).toBe('Cocina ya hizo Elote en vaso. Ya no se cambia.');
  });

  it('si cocina hizo lo que se quitaba, regresa al pedido y se dice por qué', async () => {
    const host = await openEdit();
    await takeOff(host, 'Elote en vaso');
    expect(host.text).toContain('Se quita');

    await host.fromCounter(done('elote'));
    expect(host.text).not.toContain('Se quita');
    expect(told()).toBe('Cocina ya hizo Elote en vaso. Para quitarlo, di por qué.');

    // Se dice una vez, y con el motivo sí se quita.
    TestBed.inject(Notices).hide();
    await takeOff(host, 'Elote en vaso');
    await host.tap('Salió mal', 'Quitar');
    expect(host.text).toContain('Se quita');
    expect(told()).toBeUndefined();
  });

  it('si cocina terminó varios de los que se quitaban, un solo aviso los cuenta', async () => {
    const host = await openEdit();
    await takeOff(host, 'Elote en vaso');
    await takeOff(host, 'Papas preparadas');

    await host.fromCounter(done('elote'), done('papas'));

    expect(told()).toBe('Cocina ya hizo 2 productos. Para quitarlos, di por qué.');
  });

  it('si quitan del menú lo que se agregaba, dice cuál es y no guarda', async () => {
    const host = await openEdit();
    await host.tap('Agua fresca');
    await host.changeMenu((menu) => ({
      ...menu,
      products: menu.products.filter((product) => product.id !== '@water'),
    }));
    expect(host.text).toContain('Ya no está en el menú');

    await host.tap('Guardar');

    expect(told()).toBe('Quita Agua fresca: ya no está en el menú');
    expect(host.text).not.toContain('Cambios al');
  });

  it('quitar todo es cancelar el pedido', async () => {
    const host = await openEdit();
    await takeOff(host, 'Papas preparadas');
    await takeOff(host, 'Elote en vaso');
    await host.tap('Cancelar pedido', 'Tardó mucho', 'Cancelar pedido');

    expect(orderOf(host)).toMatchObject({ status: 'cancelled', cancelReason: 'Tardó mucho' });
  });

  it('cambiar el único producto por otro no cancela el pedido', async () => {
    const host = await openEdit({
      type: 'item.cancel',
      payload: { orderId: 'pedido', itemId: 'papas' },
    });
    await takeOff(host, 'Elote en vaso');
    await host.tap('Papas preparadas', 'Guardar', 'Guardar sin devolver');

    expect(orderOf(host).status).toBe('open');
    expect(orderOf(host).items.filter((item) => item.cancelledAt === null)).toHaveLength(1);
  });

  it('respeta el precio con el que ordenó', async () => {
    const catalog = {
      ...EXAMPLE_SHOP.catalog,
      products: EXAMPLE_SHOP.catalog.products.map((product) =>
        product.id === '@corn' ? { ...product, basePrice: 90 } : product,
      ),
    };
    const host = await ShopHost.open({ state: { catalog } });
    await host.fromCounter(...PAID);
    await host.tap('Abiertos', 'Ver pedido', 'Editar');
    await tapLine(host, 'Elote en vaso');
    await host.tap('Grande', 'Listo');

    expect(host.text).toContain('Total $115');
  });

  it('un producto se duplica con sus opciones', async () => {
    const host = await openEdit();
    await tapLine(host, 'Elote en vaso');
    await host.tap('Duplicar', 'Guardar', 'Guardar sin cobrar');

    expect(orderOf(host).items).toHaveLength(3);
    expect(orderOf(host).items[2].options.map((option) => option.optionItemId)).toEqual(['@small']);
  });

  it('regresar un producto y volver a sus opciones dejan todo como estaba', async () => {
    const host = await openEdit();
    await takeOff(host, 'Papas preparadas');
    await host.tap('Regresar');
    await tapLine(host, 'Elote en vaso');
    await host.tap('Grande', 'Listo');
    await tapLine(host, 'Elote en vaso');
    await host.tap('Chico', 'Listo');

    expect(host.isDisabled('Guardar')).toBe(true);
  });

  it('los cambios siguen ahí al ir a otra pantalla, y descartarlos se puede deshacer', async () => {
    const host = await openEdit();
    await host.tap('Agua fresca', 'Caja', 'Abiertos', 'Ver pedido', 'Editar');
    expect(host.text).toContain('Total $115.50');

    await host.tap('Descartar');
    expect(host.app.path).toBe('/mostrador/abiertos');
    expect(host.app.page.querySelector('nav [aria-current]')?.textContent).toContain('Abiertos');
    TestBed.inject(Notices).notice()?.undo?.();
    await host.settle();
    expect(host.app.path).toBe('/mostrador/editar/pedido');
    expect(host.text).toContain('Total $115.50');
  });

  it('un pedido listo al que se le agrega algo regresa a cocina', async () => {
    const host = await openEdit(done('elote'), done('papas'));
    expect(orderOf(host).status).toBe('ready');
    await host.tap('Agua fresca', 'Guardar', 'Guardar sin cobrar');

    expect(orderOf(host).status).toBe('open');
  });

  it('un pedido entregado no se edita', async () => {
    const host = await openEdit(done('elote'), done('papas'));
    await host.fromCounter({ type: 'order.deliver', payload: { orderId: 'pedido' } });
    expect(host.text).toContain('Este pedido ya se entregó');
  });

  it('un pedido que no existe dice a dónde ir', async () => {
    const host = await ShopHost.open({ path: '/mostrador/editar/no-existe' });
    await host.fromCounter(DAY);
    expect(host.text).toContain('No encontramos ese pedido');
    await host.tap('Ver abiertos');
    expect(host.app.path).toBe('/mostrador/abiertos');
  });
});

describe('Editar en celular', () => {
  useNarrowScreen();

  it('empieza por el pedido, y de ahí se va al menú', async () => {
    const host = await openEdit();
    const dialog = (): Element | null => host.app.page.querySelector('dialog');
    expect(dialog()?.textContent).toContain('Editando el 43 de Ana');

    await tapLine(host, 'Elote en vaso', 'dialog');
    await host.tap('Grande', 'Guardar $75');
    expect(dialog()?.textContent).toContain('Cambió');

    await host.tap('Agregar productos');
    expect(dialog()).toBeNull();
    await host.tap('Agua fresca');
    expect(host.text).toContain('Total $135.50');

    await host.tap('Guardar', 'Guardar sin cobrar');
    expect(orderOf(host).items).toHaveLength(3);
  });
});

describe('Corregir desde Abiertos', () => {
  const DELIVERED = [...PAID, done('elote'), done('papas')];

  async function openDetail(host: ShopHost, view: string): Promise<void> {
    await host.tap('Abiertos', view, 'Ver pedido');
  }

  it('devuelve un producto de un pedido entregado', async () => {
    const host = await ShopHost.open();
    await host.fromCounter(...DELIVERED, {
      type: 'order.deliver',
      payload: { orderId: 'pedido' },
    });
    await openDetail(host, 'Terminados 1');
    host.app.page
      .querySelector<HTMLButtonElement>('[aria-label="Devolver Papas preparadas"]')
      ?.click();
    await host.settle();
    await host.tap('Salió mal', 'Devolver $40', 'Efectivo');
    await host.type(PIN);

    expect(orderOf(host)).toMatchObject({ status: 'delivered', total: 55, balance: 0 });
  });

  it('una entrega se deshace solo durante el primer minuto', async () => {
    const host = await ShopHost.open();
    await host.fromCounter(...DELIVERED, {
      type: 'order.deliver',
      payload: { orderId: 'pedido' },
    });
    await openDetail(host, 'Terminados 1');
    await host.tap('Deshacer entrega');
    expect(orderOf(host).status).toBe('ready');

    const deliveredAt = new Date(Date.now() - 5 * 60_000).toISOString();
    host.shop.state = {
      ...host.shop.state,
      revision: host.shop.state.revision + 1,
      orders: [{ ...orderOf(host), status: 'delivered', deliveredAt }],
    };
    host.app.announce();
    await host.settle();
    expect(host.text).not.toContain('Deshacer entrega');
  });

  it('el historial dice quién hizo qué', async () => {
    const host = await ShopHost.open();
    await host.fromCounter(...PAID);
    await openDetail(host, 'Por entregar 1');
    await host.tap('Historial');

    expect(host.text).toContain('1 producto por $40. Cobró $40 en efectivo');
    expect(host.text).toContain('Caro · Barra');
  });

  it('sin cocina, lo que pide un cliente se contesta en el mostrador', async () => {
    const host = await ShopHost.open();
    await host.fromCounter(...PAID);
    host.shop.state = {
      ...host.shop.state,
      revision: host.shop.state.revision + 1,
      orders: host.shop.state.orders.map((order) => ({
        ...order,
        items: order.items.map((item) =>
          item.id === 'papas' ? { ...item, source: 'customer', requestState: 'pending' } : item,
        ),
      })),
    };
    host.app.announce();
    await host.tap('Abiertos');
    expect(host.text).toContain('43 Ana quiere agregar:');
    const now = performance.now();
    const clock = vi.spyOn(performance, 'now').mockReturnValue(now + 1000);
    await host.tap('Aceptar');
    clock.mockRestore();

    expect(orderOf(host).items[1].requestState).toBe('accepted');
  });
});
