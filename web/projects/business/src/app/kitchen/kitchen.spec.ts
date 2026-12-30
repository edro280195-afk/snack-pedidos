import { TestBed } from '@angular/core/testing';
import { Order } from 'shared';
import { vi } from 'vitest';
import { Change } from '../shop/shop-store';
import { ShopHost } from '../testing/shop-host';
import { EXAMPLE_SHOP } from '../testing/fake-shop';
import { Notices } from '../ui/notices';
import { Sounds } from './sounds';

const DAY: Change = { type: 'day.open', payload: { salesDayId: 'dia', openingCash: 0 } };

const sell = (
  folio: number,
  name: string,
  ...items: readonly (readonly [product: string, ...options: string[]])[]
): Change => ({
  type: 'order.create',
  payload: {
    orderId: `pedido-${String(folio)}`,
    salesDayId: 'dia',
    folio,
    publicToken: `enlace-${String(folio)}`,
    customerName: name,
    items: items.map(([productId, ...optionIds], index) => ({
      itemId: `${String(folio)}-${String(index)}`,
      productId,
      optionIds,
      unitPrice: 50,
    })),
  },
});

/** Un pedido con un producto por hacer y otro que el cliente quiere agregar. */
async function withRequest(): Promise<ShopHost> {
  const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
  await host.fromCounter(DAY, sell(1, 'Mariana', ['@chips'], ['@corn', '@small']));
  const [order] = host.shop.state.orders;
  const asked: Order = {
    ...order,
    items: order.items.map((item) =>
      item.id === '1-1' ? { ...item, source: 'customer', requestState: 'pending' } : item,
    ),
  };
  host.shop.state = {
    ...host.shop.state,
    revision: host.shop.state.revision + 1,
    orders: [asked],
  };
  host.app.announce();
  await host.settle();
  return host;
}

describe('Cocina', () => {
  let clock = 0;

  beforeEach(() => {
    localStorage.clear();
    // Cada toque llega ya acomodada la pantalla.
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 1000));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sin caja abierta dice por qué no hay nada', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    expect(host.text).toContain('La caja está cerrada');

    await host.fromCounter(DAY);
    expect(host.text).toContain('Todo listo');
  });

  it('un pedido aparece solo, con sus opciones y lo que lleva sin algo', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@corn', '@large', '@cheese', '@no-chili']));

    expect(host.text).toContain('1 en fila');
    expect(host.text).toContain('Grande, Queso');
    expect(host.app.page.querySelector('.without')?.textContent).toContain('Sin chile');
    expect(host.text).not.toContain('$');
  });

  it.each([
    ['María Guadalupe Hernández de la Garza', '1 María Guadalupe…: listo'],
    ['Maximilianoalejandroguillermo', '1 Maximilianoalejandro…: listo'],
    ['Lupita la de enfrente', '1 Lupita la de…: listo'],
    ['Lupita la de al lado', '1 Lupita la de al lado: listo'],
  ])('el aviso de %s deja leer que ya está listo', async (name, message) => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, name, ['@corn', '@small']));
    await host.tap('Elote en vaso');

    expect(TestBed.inject(Notices).notice()?.message).toBe(message);
  });

  it('al marcar el último sale de la lista y se puede deshacer', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@corn', '@small'], ['@water']));
    await host.tap('Elote en vaso');
    expect(host.text).toContain('1 en fila');
    await host.tap('Agua fresca');

    expect(host.shop.state.orders[0].status).toBe('ready');
    expect(host.text).toContain('0 en fila');
    const notice = TestBed.inject(Notices).notice();
    expect(notice?.message).toBe('1 Ana: listo');

    notice?.undo?.();
    await host.settle();
    expect(host.shop.state.orders[0].status).toBe('open');
    expect(host.text).toContain('1 en fila');
  });

  it('un producto marcado por error se desmarca', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@corn', '@small'], ['@water']));
    await host.tap('Elote en vaso', 'Elote en vaso');

    expect(host.shop.state.orders[0].items[0].doneAt).toBeNull();
  });

  it('un doble toque no marca lo que quedó debajo del dedo', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@water']), sell(2, 'Beto', ['@chips']));
    await host.tap('Agua fresca');
    clock -= 1900;
    await host.tap('Papas preparadas');
    expect(host.shop.state.orders[1].status).toBe('open');

    await host.tap('Papas preparadas');
    expect(host.shop.state.orders[1].status).toBe('ready');
  });

  it('lo agregado y lo que cambió se ven en la misma tarjeta', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@corn', '@small']), sell(2, 'Beto', ['@chips']));
    const order = { orderId: 'pedido-1' };
    await host.fromCounter(
      {
        type: 'item.update',
        payload: { ...order, itemId: '1-0', optionIds: ['@large'], unitPrice: 75 },
      },
      {
        type: 'order.addItems',
        payload: {
          ...order,
          items: [{ itemId: 'mas', productId: '@water', optionIds: [], unitPrice: 20 }],
        },
      },
    );

    const [ticket] = Array.from(host.app.page.querySelectorAll('app-ticket-card'));
    expect(ticket.textContent).toContain('Ana');
    expect(ticket.textContent).toContain('Cambió');
    expect(ticket.textContent).toContain('Antes: Chico');
    expect(ticket.textContent).toContain('Agregado');
    expect(ticket.querySelectorAll('.fresh')).toHaveLength(2);
  });

  it('lo cancelado se queda tachado hasta tocar "Enterado"', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@corn', '@small'], ['@water']));
    await host.fromCounter({
      type: 'item.cancel',
      payload: { orderId: 'pedido-1', itemId: '1-0' },
    });
    expect(host.app.page.querySelector('.crossed')?.textContent).toContain('Cancelado');

    await host.tap('Enterado');
    expect(host.app.page.querySelector('.crossed')).toBeNull();
    expect(host.text).toContain('1 en fila');
  });

  it('un pedido cancelado se quita con un solo "Enterado"', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@corn', '@small'], ['@water']));
    await host.fromCounter({
      type: 'order.cancel',
      payload: { orderId: 'pedido-1', reason: 'Tardó mucho' },
    });
    expect(host.text).toContain('0 en fila');

    await host.tap('Enterado');
    expect(host.text).toContain('Todo listo');
    expect(host.shop.state.orders[0].items.every((item) => item.cancelSeenAt !== null)).toBe(true);
  });

  it('acepta lo que pide un cliente', async () => {
    const host = await withRequest();
    expect(host.text).toContain('1 Mariana quiere agregar:');
    await host.tap('Aceptar');

    expect(host.text).not.toContain('quiere agregar');
    expect(host.app.page.querySelectorAll('app-ticket-card .line')).toHaveLength(2);
  });

  it('si no se puede, le dice al cliente por qué', async () => {
    const host = await withRequest();
    await host.tap('No se puede');
    expect(host.isDisabled('Avisar que no se puede')).toBe(true);
    await host.tap('Se acabó', 'Avisar que no se puede');

    expect(host.shop.state.orders[0].items[1]).toMatchObject({
      requestState: 'rejected',
      rejectReason: 'Se acabó',
    });
    expect(host.text).not.toContain('quiere agregar');
  });

  it('un pedido sin nombre lo dice, en vez de dejar el hueco', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, '', ['@water']));
    expect(host.app.page.querySelector('app-ticket-card .name')?.textContent).toBe('Sin nombre');
  });

  it('al elegir qué ver dice cuántos pedidos esperan en cada parte', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@corn', '@small'], ['@water']));
    await host.fromCounter(sell(2, 'Luis', ['@water']));
    await host.tap('Ver: Todo');
    const parts = Array.from(host.app.page.querySelectorAll('.parts button'), (part) =>
      part.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(parts).toContain('Todo 2 en fila');
    expect(parts).toContain('Bebidas 2 en fila');
    expect(parts.filter((part) => part.endsWith(' 1 en fila'))).toHaveLength(1);
  });

  it('el filtro se recuerda en esa tableta', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@corn', '@small'], ['@water']));
    await host.tap('Ver: Todo', 'Bebidas');
    expect(host.app.page.querySelectorAll('app-ticket-card .line')).toHaveLength(1);
    await host.tap('Agua fresca');
    expect(TestBed.inject(Notices).notice()?.message).toBe('1 Ana: tu parte está lista');
    expect(host.text).toContain('Nada en Bebidas');

    const state = host.shop.state;
    TestBed.resetTestingModule();
    const again = await ShopHost.open({ role: 'kitchen', staffId: '@cook', state });
    expect(again.text).toContain('Nada en Bebidas');
    await again.tap('Ver todo');
    expect(again.text).toContain('Elote en vaso');
  });

  it('suena por lo que llega, no por lo que ya estaba', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    const play = vi.spyOn(TestBed.inject(Sounds), 'play');
    await host.fromCounter(DAY);
    expect(play).not.toHaveBeenCalled();

    await host.fromCounter(sell(1, 'Ana', ['@water']));
    expect(play).toHaveBeenLastCalledWith('order');
    await host.fromCounter({
      type: 'item.cancel',
      payload: { orderId: 'pedido-1', itemId: '1-0' },
    });
    expect(play).toHaveBeenLastCalledWith('change');
    await host.tap('Enterado');
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('el volumen se ajusta con botones y se recuerda', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.tap('Sonido', 'Más alto', 'Más alto');
    expect(host.text).toContain('Volumen 5 de 5');
    expect(host.isDisabled('Más alto')).toBe(true);
    for (let level = 5; level > 0; level--) {
      await host.tap('Más bajo');
    }

    await host.tap('Cerrar');
    expect(host.text).toContain('Sin sonido');
  });

  it('marca lo que se acabó', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.tap('Agotado', 'Papas preparadas');
    const chips = host.shop.state.catalog.products.find((product) => product.id === '@chips');
    expect(chips?.available).toBe(false);
  });

  it('dos toques seguidos en lo agotado cuentan los dos', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.tap('Agotado');

    host.app.control('Papas preparadas').click();
    host.app.control('Papas preparadas').click();
    await host.settle();

    const chips = host.shop.state.catalog.products.find((product) => product.id === '@chips');
    expect(chips?.available).toBe(true);
  });

  it('pasados los minutos del negocio dice "Tarde"', async () => {
    const host = await ShopHost.open({ role: 'kitchen', staffId: '@cook' });
    await host.fromCounter(DAY, sell(1, 'Ana', ['@water']));
    expect(host.text).toContain('0 min');
    expect(host.text).not.toContain('Tarde');

    const minutes = EXAMPLE_SHOP.business.lateMinutes + 1;
    const old = new Date(Date.now() - minutes * 60_000).toISOString();
    host.shop.state = {
      ...host.shop.state,
      revision: host.shop.state.revision + 1,
      orders: host.shop.state.orders.map((order) => ({ ...order, createdAt: old })),
    };
    host.app.announce();
    await host.settle();
    expect(host.text).toContain('Tarde');
  });
});
