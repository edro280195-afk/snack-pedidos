import { TestBed } from '@angular/core/testing';
import { Notices } from '../ui/notices';
import { EXAMPLE_SHOP, PIN } from '../testing/fake-shop';
import { useNarrowScreen } from '../testing/narrow-screen';
import { ShopHost } from '../testing/shop-host';

/** Un pedido de papas ($40) pagado con un billete de $50. */
async function sellChips(host: ShopHost): Promise<void> {
  await host.tap('Papas preparadas', 'Cobrar $40', '$50', 'Enviar a cocina');
  await host.nextOrder();
}

describe('Mostrador', () => {
  it('el segundo toque de "Enviar a cocina" no se lleva la hoja del cambio', async () => {
    const host = await ShopHost.open();
    await host.openDay(5);
    await host.tap('Papas preparadas', 'Cobrar $40', '$50', 'Enviar a cocina', 'Mostrar QR');
    expect(host.text).toContain('Dale $10 de cambio');
    await host.tap('Cerrar');
    expect(host.text).toContain('Dale $10 de cambio');

    await host.nextOrder();
    expect(host.text).not.toContain('Dale $10 de cambio');
  });

  it('al cliente solo se le enseña su QR, su nombre y su número', async () => {
    const host = await ShopHost.open();
    await host.openDay(5);
    await host.tap('Papas preparadas', 'Cobrar $40', '$50');
    await host.write('Nombre del cliente', 'María');
    await host.tap('Enviar a cocina');
    expect(host.text).toContain('Dale $10 de cambio');
    expect(document.querySelector('app-order-qr')).toBeNull();

    await host.showPass();
    const pass = document.querySelector('app-customer-pass');
    expect(pass?.querySelector('app-order-qr')).not.toBeNull();
    expect(pass?.querySelector('.stub')?.textContent).toMatch(/^\s*María\s*Pedido \d+\s*$/);
    expect(host.text).not.toContain('de cambio');

    // El segundo toque de "Mostrar QR" tampoco se lo lleva.
    await host.tap('Siguiente pedido');
    expect(document.querySelector('app-customer-pass')).not.toBeNull();
    await host.nextOrder();
    expect(document.querySelector('app-customer-pass')).toBeNull();
  });

  it('"Ver QR" enseña lo mismo al cliente y quita el aviso que era del cajero', async () => {
    const host = await ShopHost.open();
    await host.openDay(5);
    await host.tap('Papas preparadas', 'Cobrar $40', 'Exacto');
    await host.write('Nombre del cliente', 'María');
    await host.tap('Enviar a cocina');
    await host.nextOrder();
    await host.tap('Abiertos', 'Ver pedido');
    TestBed.inject(Notices).show('Cobrado. Dale $20 de cambio');
    await host.tap('Ver QR');

    const pass = document.querySelector('app-customer-pass');
    expect(pass?.querySelector('.stub')?.textContent).toMatch(/^\s*María\s*Pedido \d+\s*$/);
    expect(host.text).not.toContain('de cambio');
  });

  it('sin cambio que dar, el QR sale luego luego', async () => {
    const host = await ShopHost.open();
    await host.openDay(5);
    await host.tap('Papas preparadas', 'Cobrar $40', 'Exacto', 'Enviar a cocina');
    expect(document.querySelector('app-customer-pass')).not.toBeNull();
    expect(host.text).not.toContain('Mostrar QR');
  });

  it('un día completo cuadra al centavo', async () => {
    const host = await ShopHost.open();
    expect(host.text).toContain('¿Con cuánto abres?');
    await host.openDay(5);

    // 1. Efectivo: 55 + 40 + 20.50 = 115.50, paga con 200.
    await host.tap('Elote en vaso', 'Papas preparadas', 'Agua fresca');
    await host.tap('Cobrar $115.50', '$200');
    expect(host.text).toContain('Dale $84.50 de cambio');
    await host.write('Nombre del cliente', 'María');
    await host.tap('Enviar a cocina');
    expect(host.text).toMatch(/Pedido \d+ enviado/);
    expect(host.text).toContain('Dale $84.50 de cambio');
    await host.nextOrder();

    // 2. Tarjeta: un elote grande, 75.
    await host.tap('Elote en vaso', 'Grande', 'Cobrar $75', 'Tarjeta');
    expect(host.isDisabled('Enviar a cocina')).toBe(true);
    await host.tap('Ya pasó', 'Enviar a cocina');
    await host.nextOrder();

    // 3. Transferencia que se revisa después: 40.
    await host.tap('Papas preparadas', 'Cobrar $40', 'Transferencia', 'Revisar después');
    await host.tap('Enviar a cocina');
    await host.nextOrder();

    // 4. Dividido: 55 + 55 + 40 = 150, 100 con tarjeta y 50 en efectivo.
    await host.tap(
      'Elote en vaso',
      'Elote en vaso',
      'Papas preparadas',
      'Cobrar $150',
      'Dividir pago',
      'Este pago',
    );
    await host.type('100');
    await host.tap('Listo', 'Tarjeta', 'Ya pasó', 'Agregar y seguir');
    expect(host.text).toContain('Falta $50');
    await host.tap('Exacto', 'Enviar a cocina');
    await host.nextOrder();

    // 5. Se cancela el 2 y se devuelven 75 en efectivo.
    await host.tap('Abiertos');
    await openOrder(host, 2);
    await host.tap('Cancelar pedido', 'Ya no lo quiso', 'Cancelar pedido');
    expect(host.text).toContain('Devuelve $75');
    await host.tap('Devolver', 'Efectivo');
    await host.type(PIN);
    expect(host.text).not.toContain('Devuelve $75');

    // 6. Dos salidas: 150 y 30.50.
    await host.tap('Caja', 'Sacar dinero');
    await host.type('150');
    await host.tap('Pago a proveedor', 'Seguir con $150', 'Don Beto', 'Solo fue un pago');
    await host.type(PIN);
    expect(host.text).toContain('Pago a Don Beto');
    await host.tap('Sacar dinero');
    await host.type('30.5');
    await host.tap('Otro');
    await host.write('Escribe el motivo', 'Bolsas para llevar');
    await host.tap('Sacar $30.50');
    await host.type(PIN);
    expect(host.text).toContain('Bolsas para llevar');

    // El corte espera a que todo esté entregado y la transferencia revisada.
    await host.tap('Hacer corte');
    expect(host.text).toContain('Faltan 3 pedidos');
    await host.tap('Ver pedidos');
    for (let pending = 0; pending < 3; pending++) {
      await host.tap('Ya está listo', 'Entregar');
    }

    expect(host.text).toContain('Nada pendiente');
    await host.tap('Caja', 'Ya cayó', 'Hacer corte');

    // Efectivo: 500 + 115.50 + 50 − 75 − 150 − 30.50 = 410. Tarjeta: 75 + 100 = 175. Transferencia: 40.
    await host.type(PIN);
    await host.count({ 100: 4, 10: 1 });
    expect(host.text).not.toContain('Cuadra');
    await host.tap('Seguir');
    await host.type('175');
    await host.tap('Seguir', 'Sí, $40');
    expect(host.text).toContain('Cuadra exacto');
    await host.tap('Seguir');
    await host.type('300');
    expect(host.text).toContain('Te llevas $110');
    await host.tap('Cerrar el día');

    expect(host.text).toContain('Día cerrado');
    expect(host.shop.state.day).toBeNull();
    expect(host.shop.state.lastDay).toMatchObject({
      leftForNext: 300,
      totals: {
        expectedCash: 410,
        countedCash: 410,
        expectedCard: 175,
        countedCard: 175,
        expectedTransfer: 40,
        countedTransfer: 40,
        differenceReason: null,
      },
    });
  });

  it('tres productos en efectivo se cobran en 10 toques o menos', async () => {
    const host = await ShopHost.open();
    await host.openDay(5);

    host.taps = 0;
    // El caso más largo: los tres llevan tamaño.
    await host.tap('Elote en vaso', 'Elote en vaso', 'Elote en vaso', 'Cobrar $165', '$200');
    await host.tap('Enviar a cocina');
    await host.nextOrder();

    expect(host.taps).toBeLessThanOrEqual(10);
    expect(host.shop.state.orders).toHaveLength(1);
    expect(host.shop.state.orders[0].customerName).toBeNull();
  });

  it('lo único que se escribe al vender es el nombre', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Elote en vaso');
    expect(host.app.page.querySelectorAll('input, textarea')).toHaveLength(0);

    await host.tap('Cobrar $55');
    expect(host.app.page.querySelectorAll('input, textarea')).toHaveLength(1);
  });

  it('un pedido puede quedar por cobrar y se cobra al entregarlo', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Papas preparadas', 'Cobrar $40', 'Paga al recoger');
    await host.nextOrder();
    await host.tap('Abiertos');
    expect(host.text).toContain('Falta cobrar');

    await host.tap('Ya está listo', 'Cobrar y entregar', '$50', 'Cobrar y entregar');

    expect(host.text).toContain('Nada pendiente');
    expect(host.shop.state.orders[0]).toMatchObject({ status: 'delivered', balance: 0 });
    expect(TestBed.inject(Notices).notice()?.message).toBe(
      'Cobrado y entregado. Dale $10 de cambio',
    );
  });

  it('si otra persona ya lo cobró, la hoja se cierra y lo dice', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Papas preparadas', 'Cobrar $40', 'Paga al recoger');
    await host.nextOrder();
    await host.tap('Abiertos', 'Ya está listo', 'Cobrar y entregar');
    expect(host.text).toContain('Cobrar pedido 1');

    await host.fromCounter({
      type: 'payment.add',
      payload: {
        orderId: host.shop.state.orders[0]?.id ?? '',
        paymentId: 'otro',
        kind: 'payment',
        method: 'cash',
        amount: 40,
        tendered: 40,
        verified: true,
      },
    });

    expect(host.text).not.toContain('Cobrar pedido 1');
    expect(TestBed.inject(Notices).notice()?.message).toBe('El pedido 1 ya se cobró');
  });

  it('en tableta el pedido se ve a un lado y se pasa de uno a otro sin cerrar nada', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await sellChips(host);
    await sellChips(host);
    await host.tap('Abiertos');
    expect(host.text).toContain('Toca un pedido para verlo');

    await openOrder(host, 2);
    await openOrder(host, 1);
    expect(host.app.page.querySelector('dialog[open]')).toBeNull();
    expect(host.app.page.querySelector('app-order-detail .folio')?.textContent).toBe('1');

    await host.tap('Cancelar pedido', 'Cerrar');
    expect(host.app.page.querySelector('app-order-detail .folio')?.textContent).toBe('1');
    await host.tap('Ya está listo', 'Entregar');
    expect(host.app.page.querySelector('app-order-detail')).toBeNull();
  });

  it('si otra persona ya devolvió el dinero, la hoja se cierra y lo dice', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await sellChips(host);
    await host.tap('Abiertos');
    await openOrder(host, 1);
    await host.tap('Cancelar pedido', 'Ya no lo quiso', 'Cancelar pedido', 'Devolver');

    await host.fromCounter({
      type: 'payment.add',
      payload: {
        orderId: host.shop.state.orders[0]?.id ?? '',
        paymentId: 'otro',
        kind: 'refund',
        method: 'cash',
        amount: 40,
        verified: true,
      },
    });

    expect(TestBed.inject(Notices).notice()?.message).toBe('El dinero del pedido 1 ya se devolvió');
  });

  it('una transferencia por revisar no se ve como pagada', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Papas preparadas', 'Cobrar $40', 'Transferencia', 'Revisar después');
    await host.tap('Enviar a cocina');
    await host.nextOrder();
    await host.tap('Abiertos');
    expect(host.text).toContain('Revisa la transferencia');

    await openOrder(host, 1);
    await host.tap('Ya cayó');
    expect(host.text).toContain('Pagado');
    expect(host.text).not.toContain('Ya cayó');
  });

  it('dos toques seguidos al mismo billete cuentan como dos', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Papas preparadas', 'Papas preparadas', 'Cobrar $80');
    const fifty = host.app.control('$50');
    fifty.click();
    fifty.click();
    await host.settle();

    expect(host.text).toContain('Dale $20 de cambio');
  });

  it('entregar se puede deshacer', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await sellChips(host);
    await host.tap('Abiertos', 'Ya está listo', 'Entregar');

    TestBed.inject(Notices).notice()?.undo?.();
    await host.settle();

    expect(host.shop.state.orders[0].status).toBe('ready');
    expect(host.text).toContain('Listos para entregar 1');
  });

  it('con pantalla de cocina, el mostrador no marca lo que falta preparar', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    host.shop.kitchenSeenAt = new Date().toISOString();
    await sellChips(host);
    await host.tap('Inicio', 'Mostrador', 'Abiertos');

    expect(host.text).toContain('Ver pedido');
    expect(host.text).not.toContain('Ya está listo');
  });

  it('lo agotado se ve apagado y no se puede vender', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Marcar agotado', 'Papas preparadas', 'Listo');

    expect(host.text).toContain('Agotado');
    expect(host.isDisabled('Papas preparadas')).toBe(true);
  });

  it('marcar agotado se puede deshacer', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Marcar agotado', 'Papas preparadas');
    expect(TestBed.inject(Notices).notice()?.message).toBe('Papas preparadas: agotado');

    TestBed.inject(Notices).notice()?.undo?.();
    await host.settle();
    await host.tap('Listo');

    expect(host.isDisabled('Papas preparadas')).toBe(false);
  });

  it('si se olvida "Listo", marcar agotado se apaga solo y se vuelve a vender', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await host.tap('Marcar agotado');
      vi.advanceTimersByTime(8_000);
      await host.tap('Agua fresca');
      // Cada toque da más tiempo.
      vi.advanceTimersByTime(8_000);
      await host.settle();
      expect(host.text).toContain('Toca lo que se acabó');

      vi.advanceTimersByTime(3_000);
      await host.settle();
      expect(host.text).not.toContain('Toca lo que se acabó');
    } finally {
      vi.useRealTimers();
    }

    await host.tap('Papas preparadas', 'Cobrar $40');
    const product = (id: string) => host.shop.state.catalog.products.find((one) => one.id === id);
    expect([product('@water')?.available, product('@chips')?.available]).toEqual([false, true]);
  });

  it('si quitan del menú algo del pedido, dice cuál es antes de enviarlo', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Papas preparadas', 'Agua fresca', 'Cobrar $60.50', '$100');
    await host.changeMenu((menu) => ({
      ...menu,
      products: menu.products.filter((product) => product.id !== '@chips'),
    }));
    expect(host.text).toContain('Quita Papas preparadas: ya no está en el menú');
    expect(host.isDisabled('Enviar a cocina')).toBe(true);

    await host.tap('Pedido');
    expect(host.text).toContain('Papas preparadasYa no está en el menú');
    host.app.page
      .querySelector<HTMLButtonElement>('[aria-label="Quitar Papas preparadas"]')
      ?.click();
    await host.settle();
    await host.tap('Cobrar $20.50', '$50', 'Enviar a cocina');
    expect(host.shop.state.orders[0].items.map((item) => item.productName)).toEqual([
      'Agua fresca',
    ]);
  });

  it('si quitan una opción ya elegida, dice en qué producto', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Elote en vaso', 'Grande', 'Cobrar $75', '$100');
    await host.changeMenu((menu) => ({
      ...menu,
      optionGroups: menu.optionGroups.map((group) => ({
        ...group,
        options: group.options.filter((option) => option.name !== 'Grande'),
      })),
    }));

    expect(host.text).toContain('Cambia Elote en vaso: una de sus opciones ya no está en el menú');
    expect(host.text).toContain('Ya no hay "Grande"');
    expect(host.isDisabled('Enviar a cocina')).toBe(true);
  });

  it('el pedido sigue ahí al ir a Abiertos y volver', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Papas preparadas', 'Abiertos', 'Tomar pedido');

    expect(host.text).toContain('Cobrar $40');
  });

  it('un renglón se cambia, se duplica y se quita', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Elote en vaso', 'Listo');
    const line = '.line';
    host.app.page.querySelector<HTMLButtonElement>(line)?.click();
    await host.settle();
    await host.tap('Grande', 'Sin chile', 'Listo');
    expect(host.app.page.querySelector(line)?.textContent).toContain('Grande, Sin chile');

    host.app.page.querySelector<HTMLButtonElement>(line)?.click();
    await host.settle();
    await host.tap('Duplicar');
    expect(host.text).toContain('Cobrar $150');

    host.app.page.querySelector<HTMLButtonElement>('.take-off')?.click();
    await host.settle();
    expect(host.text).toContain('Cobrar $75');
    TestBed.inject(Notices).notice()?.undo?.();
    await host.settle();
    expect(host.text).toContain('Cobrar $150');
  });

  it('lo que se toca entra al pedido, y tocar otro producto deja el anterior como quedó', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Elote en vaso', 'Grande');
    expect(host.text).toContain('Cobrar $75');

    await host.tap('Papas preparadas');
    expect(host.text).toContain('Cobrar $115');
    expect(host.app.page.querySelector('.line')?.textContent).toContain('Grande');
    expect(host.app.page.querySelector('.product .count')?.textContent).toBe('1');
  });

  it('una categoría enseña solo lo suyo, y "Todo" regresa el menú completo', async () => {
    const host = await ShopHost.open();
    const chosen = (): string | undefined =>
      host.app.page.querySelector('nav .pick[aria-pressed="true"]')?.textContent.trim();
    await host.openDay(1);
    expect(chosen()).toBe('Todo');
    expect(host.text).toContain('Elote en vaso');

    await host.tap('Bebidas');
    expect(chosen()).toBe('Bebidas');
    expect(host.text).toContain('Agua fresca');
    expect(host.text).not.toContain('Elote en vaso');

    await host.tap('Todo');
    expect(host.text).toContain('Elote en vaso');
    expect(host.text).toContain('Agua fresca');
  });

  it('si el dueño quita la categoría que se está viendo, regresa a "Todo"', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Bebidas');
    const drinks = host.shop.state.catalog.categories.find(({ name }) => name === 'Bebidas');
    await host.changeMenu((catalog) => ({
      ...catalog,
      categories: catalog.categories.filter((category) => category !== drinks),
      products: catalog.products.filter((product) => product.categoryId !== drinks?.id),
    }));

    expect(host.text).toContain('Elote en vaso');
    expect(host.text).not.toContain('Agua fresca');
  });

  it('se puede regresar de Cobrar a agregar algo sin perder el nombre', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Papas preparadas', 'Cobrar $40');
    await host.write('Nombre del cliente', 'Beto');
    await host.tap('Pedido');
    expect(host.app.path).toBe('/mostrador');

    await host.tap('Agua fresca', 'Cobrar $60.50', '$100', 'Enviar a cocina');
    expect(host.shop.state.orders[0].customerName).toBe('Beto');
  });

  it('sin nada que cobrar, Cobrar regresa a tomar el pedido', async () => {
    const host = await ShopHost.open({ path: '/mostrador/cobrar' });

    expect(host.app.path).toBe('/mostrador');
  });

  it('sin permiso para abrir caja dice a quién pedírselo', async () => {
    const host = await ShopHost.open({ staffId: '@helper' });

    expect(host.text).toContain('Falta abrir caja');
    expect(host.text).toContain('Pídelo a Ana, Luis o Caro');
  });

  it('al abrir propone lo que se dejó en el corte anterior', async () => {
    const lastDay = {
      id: 'ayer',
      labelDate: '2026-12-25',
      sequence: 1,
      closedAt: '2026-12-26T06:00:00Z',
      leftForNext: 300,
      totals: null,
    };
    const host = await ShopHost.open({ state: { lastDay } });
    expect(host.text).toContain('Dejaste $300 en caja. ¿Está completo?');

    await host.tap('Sí, abrir con $300');

    expect(host.shop.state.day?.openingCash).toBe(300);
    expect(host.text).toContain('Toca un producto para empezar');
  });

  it('no deja sacar más dinero del que hay, y no dice cuánto hay', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await sellChips(host);
    await host.tap('Caja', 'Sacar dinero');
    await host.type('141');
    await host.tap('Retiro del dueño', 'Sacar $141');

    expect(host.text).toContain('En la caja no hay tanto dinero');
    expect(host.text).not.toContain('$140');
    expect(host.shop.state.day?.movements).toHaveLength(0);
  });

  it('un PIN equivocado no saca dinero', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Caja', 'Sacar dinero');
    await host.type('50');
    await host.tap('Retiro del dueño', 'Sacar $50');
    await host.type('9999');

    expect(host.text).toContain('PIN incorrecto');
    expect(host.shop.state.day?.movements).toHaveLength(0);
  });

  it('sin menú dice qué hacer', async () => {
    const catalog = { ...EXAMPLE_SHOP.catalog, products: [] };
    const host = await ShopHost.open({ state: { catalog } });
    await host.openDay(1);

    expect(host.text).toContain('Tu menú está vacío');
  });
});

async function openOrder(host: ShopHost, folio: number): Promise<void> {
  const card = Array.from(host.app.page.querySelectorAll('app-order-card')).find(
    (one) => one.querySelector('.folio')?.textContent === String(folio),
  );
  const open = Array.from(card?.querySelectorAll('button') ?? []).find((button) =>
    button.textContent.includes('Ver pedido'),
  );
  open?.click();
  await host.settle();
}

describe('Mostrador en celular', () => {
  useNarrowScreen();

  it('el pedido sale en una hoja, y al cerrarla se regresa a la lista', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Papas preparadas', 'Cobrar $40', 'Exacto');
    await host.tap('Enviar a cocina');
    await host.nextOrder();
    await host.tap('Abiertos');
    await openOrder(host, 1);
    expect(host.app.page.querySelector('dialog[open]')?.textContent).toContain('Pedido 1');

    await host.tap('Cerrar');
    expect(host.app.page.querySelector('app-order-detail')).toBeNull();
  });

  it('tres productos en efectivo se cobran en 10 toques o menos', async () => {
    const host = await ShopHost.open();
    await host.openDay(5);

    host.taps = 0;
    await host.tap('Elote en vaso', 'Agregar $55', 'Elote en vaso', 'Agregar $55');
    await host.tap('Elote en vaso', 'Agregar $55', 'Cobrar $165', '$200', 'Enviar a cocina');
    await host.nextOrder();

    expect(host.taps).toBeLessThanOrEqual(10);
    expect(host.shop.state.orders).toHaveLength(1);
  });

  it('sin opciones obligatorias entra con un toque, y el pedido se abre desde abajo', async () => {
    const host = await ShopHost.open();
    await host.openDay(1);
    await host.tap('Papas preparadas', 'Elote en vaso', 'Agregar $55', '2 productos');

    host.app.page.querySelectorAll<HTMLButtonElement>('dialog .line')[1].click();
    await host.settle();
    await host.tap('Grande', 'Guardar $75');
    expect(host.text).toContain('Cobrar $115');

    await host.tap('Vaciar');
    expect(host.app.page.querySelector('dialog')).toBeNull();
    expect(host.text).toContain('Toca un producto para empezar');
    TestBed.inject(Notices).notice()?.undo?.();
    await host.settle();
    expect(host.text).toContain('Cobrar $115');
  });
});
