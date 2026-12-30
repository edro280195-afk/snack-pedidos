import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import {
  AdminCatalog,
  AdminSupplier,
  AdminSupplies,
  AdminSupply,
  PurchasePage,
} from '../../api/types';
import { AppHost, cashier, me, person } from '../../testing/app-host';
import { measuresOf } from '../../supplies/quantity';
import { Notices } from '../../ui/notices';
import { entryOf, readEntry } from './quantity-field';
import { describeVisits, mapLink, weekdayIn, whatsappLink } from './supplier-texts';

const OWNER = me({ person: person() });
const SUPPLIES = '/api/admin/supplies';
const CATALOG = '/api/admin/catalog';
const PURCHASES = '/api/admin/purchases';

const supply = (id: string, name: string, changes: Partial<AdminSupply> = {}): AdminSupply => ({
  id,
  name,
  unit: 'piece',
  purchaseUnitName: null,
  purchaseUnitQuantity: null,
  minStock: 20,
  estimated: 120,
  reserved: 0,
  level: null,
  lastCountedAt: null,
  active: true,
  ...changes,
});

const supplier = (
  id: string,
  name: string,
  changes: Partial<AdminSupplier> = {},
): AdminSupplier => ({
  id,
  name,
  kind: 'visits',
  address: null,
  note: null,
  contactName: null,
  phone: null,
  visitDays: [],
  active: true,
  supplies: [],
  ...changes,
});

const CHEESE = supply('queso', 'Queso', {
  unit: 'gram',
  purchaseUnitName: 'bolsa',
  purchaseUnitQuantity: 5000,
  minStock: 2000,
  estimated: 7500,
});

const CONTENT: AdminSupplies = {
  supplies: [
    supply('vasos', 'Vaso grande', { estimated: 8, reserved: 3, level: 'low' }),
    CHEESE,
    supply('palitos', 'Palitos', { active: false }),
  ],
  productRecipes: [{ ownerId: 'vaso', lines: [{ supplyId: 'vasos', quantity: 1 }] }],
  optionRecipes: [{ ownerId: 'sin-queso', lines: [{ supplyId: 'queso', quantity: 30 }] }],
  servings: [{ productId: 'vaso', count: 5, supplyId: 'vasos' }],
  alerts: [
    {
      id: 'aviso',
      supplyId: 'vasos',
      name: 'Vaso grande',
      unit: 'piece',
      purchaseUnitName: null,
      purchaseUnitQuantity: null,
      level: 'out',
      estimated: 0,
      reserved: 0,
      productIds: ['vaso'],
    },
  ],
  suppliers: [
    supplier('beto', 'Don Beto', {
      phone: '899 123 4567',
      visitDays: [0, 1, 2, 3, 4, 5, 6],
      supplies: [{ supplyId: 'queso', lastPrice: 420 }],
    }),
  ],
  shoppingList: [
    { supplyId: 'vasos', supplierId: null, quantity: null },
    { supplyId: 'queso', supplierId: 'beto', quantity: 10_000 },
  ],
};

const EMPTY: AdminSupplies = {
  supplies: [],
  productRecipes: [],
  optionRecipes: [],
  servings: [],
  alerts: [],
  suppliers: [],
  shoppingList: [],
};

const product = (id: string, name: string, optionGroupIds: readonly string[] = []) => ({
  id,
  categoryId: 'elotes',
  name,
  basePrice: 55,
  cost: null,
  photoId: null,
  photoColor: null,
  available: true,
  active: true,
  optionGroupIds,
});

const MENU: AdminCatalog = {
  photosUrl: 'https://img.ejemplo.test/b/luna',
  categories: [{ id: 'elotes', name: 'Elotes', artKey: 'elote-en-vaso', active: true }],
  products: [product('vaso', 'Elote en vaso', ['quitar']), product('entero', 'Elote entero')],
  optionGroups: [
    {
      id: 'quitar',
      name: 'Quitar',
      kind: 'remove',
      maxSelect: 1,
      active: true,
      options: [{ id: 'sin-queso', name: 'Queso', priceDelta: 0, isDefault: false }],
    },
  ],
};

const HISTORY: PurchasePage = {
  purchases: [
    {
      id: 'compra',
      at: '2026-12-26T18:30:00Z',
      supplier: 'Don Beto',
      person: 'Ana',
      total: 840,
      paidFromDrawer: true,
      lines: [{ supplyId: 'queso', quantity: 10_000, price: 840 }],
    },
  ],
  hasMore: false,
};

async function open(path = '', content: AdminSupplies = CONTENT): Promise<AppHost> {
  const app = await AppHost.open(`/administrar/insumos${path}`, OWNER);
  await app.answer('GET', SUPPLIES, content);
  if (path === '' || path === '/cantidades') {
    await app.answer('GET', CATALOG, MENU);
  } else if (path === '/compras' && content.supplies.length > 0) {
    await app.answer('GET', PURCHASES, HISTORY);
  }

  return app;
}

/** Escribe en un campo de cantidad y elige su medida. */
async function writeQuantity(
  app: AppHost,
  label: string,
  text: string,
  measure?: string,
): Promise<void> {
  const input = app.page.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!input) {
    throw new Error(`No hay una cantidad "${label}".`);
  }

  input.value = text;
  input.dispatchEvent(new Event('input'));
  await app.settle();
  if (measure) {
    await choose(app, `[aria-label="${label}, medida"]`, measure);
  }
}

async function choose(app: AppHost, selector: string, text: string): Promise<void> {
  const select = app.page.querySelector<HTMLSelectElement>(`select${selector}`);
  const option = Array.from(select?.options ?? []).find((one) => one.text.trim() === text);
  if (!select || !option) {
    throw new Error(`No se puede elegir "${text}".`);
  }

  select.value = option.value;
  select.dispatchEvent(new Event('change'));
  await app.settle();
}

describe('Existencias', () => {
  it('enseña cuánto queda y qué falta, sin lo que ya no se usa', async () => {
    const app = await open();

    expect(app.text).toContain('7.5 kg (1.5 bolsas)');
    expect(app.text).toContain('Avisa en 2 kg');
    expect(app.text).toContain('Queda poco');
    expect(app.page.querySelector('details')?.textContent).toContain('Palitos');
  });

  it('una tienda sin insumos dice para qué sirven', async () => {
    const app = await open('', EMPTY);

    expect(app.text).toContain('¿Qué usas para preparar?');
  });

  it('agrega un insumo que se compra por bolsa', async () => {
    const app = await open('', EMPTY);

    await app.click('Agregar insumo');
    await app.write('Nombre', ' Queso ');
    Array.from(app.page.querySelectorAll<HTMLInputElement>('.units input'))[1].click();
    await app.settle();
    await choose(app, '[name="pack"]', 'Por bolsa');
    await writeQuantity(app, 'Cuánto trae', '5', 'Kilos');
    await writeQuantity(app, 'Cuánto tienes hoy', '2.5', 'Bolsas');
    await writeQuantity(app, 'Avísame cuando queden', '2', 'Kilos');
    await app.click('Guardar');

    expect(await app.answer('POST', SUPPLIES)).toEqual({
      name: 'Queso',
      unit: 'gram',
      purchaseUnitName: 'bolsa',
      purchaseUnitQuantity: 5000,
      stock: 12_500,
      minStock: 2000,
      active: true,
    });
    await app.answer('GET', SUPPLIES, CONTENT);
    expect(TestBed.inject(Notices).notice()?.message).toBe('Guardado');
  });

  it('no guarda uno nuevo sin saber cuánto hay', async () => {
    const app = await open('', EMPTY);

    await app.click('Agregar insumo');
    await app.write('Nombre', 'Vasos');
    await app.click('Guardar');

    expect(app.text).toContain('Falta cuánto tienes hoy.');
    app.http.expectNone(SUPPLIES);
  });

  it('un insumo cuenta su historia y se puede contar', async () => {
    const app = await open();

    await app.click('Queso');
    await app.answer('GET', `${SUPPLIES}/queso/history`, {
      used: 1200,
      wasted: 60,
      bought: 5000,
      entries: [
        {
          id: 'uno',
          kind: 'count',
          isFirst: false,
          quantity: -300,
          at: '2026-12-26T18:30:00Z',
          person: 'Ana',
          supplier: null,
        },
        {
          id: 'dos',
          kind: 'purchase',
          isFirst: false,
          quantity: 5000,
          at: '2026-12-26T17:00:00Z',
          person: 'Luis',
          supplier: 'Don Beto',
        },
        {
          id: 'tres',
          kind: 'count',
          isFirst: true,
          quantity: 3000,
          at: '2026-12-25T17:00:00Z',
          person: 'Ana',
          supplier: null,
        },
      ],
    });
    expect(app.text).toContain('Usado en pedidos1.2 kg');
    expect(app.text).toContain('Conteo: 300 g menos de lo esperado');
    expect(app.text).toContain('Empezaste con 3 kg');
    expect(app.text).toContain('Compra: 1 bolsaDon Beto. Luis, 26 dic');

    await app.click('Contar');
    await app.pressPin('3');
    await app.click('Guardar');
    expect(await app.answer('POST', `${SUPPLIES}/queso/count`, NOTHING_MISSING)).toEqual({
      quantity: 15_000,
    });
    await app.answer('GET', SUPPLIES, CONTENT);
    expect(app.page.querySelector('dialog')).toBeNull();
  });

  it('desde un aviso se marca agotado sin salir de aquí', async () => {
    const app = await open();

    expect(app.text).toContain('Parece que ya no hay. ¿Es cierto?');
    app.page.querySelector<HTMLButtonElement>('.sold-out button')?.click();
    await app.settle();

    expect(await app.answer('PUT', `${CATALOG}/products/vaso/available`)).toEqual({
      available: false,
    });
  });
});

const NOTHING_MISSING = { level: null, alertId: null, onShoppingList: false };

describe('Cantidades', () => {
  it('dice para cuántos alcanza y cuáles no tienen cantidades', async () => {
    const app = await open('/cantidades');

    expect(app.text).toContain('Alcanza para aprox. 5');
    expect(app.text).toContain('Sin cantidades');
    expect(app.text).toContain('Vaso grande, 1 pieza');
    expect(app.text).toContain('Menos Queso, 30 g');
  });

  it('guarda cuánto lleva un producto', async () => {
    const app = await open('/cantidades');

    await app.click('Elote entero');
    await app.click('Vaso grande');
    await app.click('Queso');
    await app.click('Guardar');
    expect(app.text).toContain('Falta cuánto lleva de Queso.');

    await writeQuantity(app, 'Queso', '45');
    await app.click('Guardar');

    expect(await app.answer('PUT', '/api/admin/recipes/products/entero')).toEqual({
      lines: [
        { supplyId: 'vasos', quantity: 1 },
        { supplyId: 'queso', quantity: 45 },
      ],
    });
  });

  it('lo de una opción se guarda aparte', async () => {
    const app = await open('/cantidades');

    await app.click('Menos Queso');
    expect(app.text).toContain('Lo que se deja de usar cuando lo piden así.');
    await writeQuantity(app, 'Queso', '0.05', 'Kilos');
    await app.click('Guardar');

    expect(await app.answer('PUT', '/api/admin/recipes/options/sin-queso')).toEqual({
      lines: [{ supplyId: 'queso', quantity: 50 }],
    });
  });
});

describe('Compras', () => {
  it('agrupa la lista por proveedor y deja pedir por su WhatsApp', async () => {
    const app = await open('/compras');

    const titles = Array.from(app.page.querySelectorAll('section h2'), (title) =>
      title.textContent.trim(),
    );
    expect(titles).toEqual(['Don Beto', 'Sin proveedor']);
    expect(app.text).toContain('Hoy viene');
    expect(app.text).toContain('Último precio: $420 por bolsa');
    const link = new URL((app.control('Pedir por WhatsApp') as HTMLAnchorElement).href);
    expect(link.origin + link.pathname).toBe('https://wa.me/528991234567');
    expect(link.searchParams.get('text')).toBe(
      'Hola, soy de Elotes Luna. Necesito:\n- Queso: 2 bolsas',
    );
  });

  it('comparte la lista con el menú del teléfono', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue();
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator) as Navigator, { share }));
    const app = await open('/compras');

    await app.click('Compartir lista');

    expect(share).toHaveBeenCalledWith({
      title: 'Lista de compras',
      text: 'Don Beto\n- Queso: 2 bolsas\n\nSin proveedor\n- Vaso grande',
    });
    vi.unstubAllGlobals();
  });

  it('una tienda no se llama: se ve en el mapa y se le manda la lista a quien va', async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue();
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator) as Navigator, { share }));
    const app = await open('/compras', {
      ...CONTENT,
      suppliers: [
        supplier('club', 'City Club', {
          kind: 'store',
          address: 'Blvd. Hidalgo',
          phone: '899 123 4567',
          visitDays: [0, 1, 2, 3, 4, 5, 6],
        }),
      ],
      shoppingList: [{ supplyId: 'queso', supplierId: 'club', quantity: 10_000 }],
    });

    expect(app.text).toContain('Hoy te toca ir');
    expect(app.text).not.toContain('Pedir por WhatsApp');
    const map = new URL((app.control('Ver en el mapa') as HTMLAnchorElement).href);
    expect(map.searchParams.get('query')).toBe('City Club, Blvd. Hidalgo');
    await app.click('Mandar a quien va');
    expect(share).toHaveBeenCalledWith({
      title: 'Lista de compras',
      text: 'City Club\n- Queso: 2 bolsas',
    });
    vi.unstubAllGlobals();
  });

  it('dice dónde sale más barato, y primero quién lo vende', async () => {
    const app = await open('/compras', {
      ...CONTENT,
      suppliers: [
        supplier('abarrotes', 'Abarrotes Luz'),
        supplier('beto', 'Don Beto', { supplies: [{ supplyId: 'queso', lastPrice: 420 }] }),
        supplier('club', 'City Club', {
          kind: 'store',
          supplies: [{ supplyId: 'queso', lastPrice: 389 }],
        }),
      ],
    });
    await app.click('Queso');

    const places = Array.from(app.page.querySelectorAll('[aria-label="Dónde lo compras"] button'));
    expect(places.map((place) => place.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Don Beto $420',
      'City Club $389 Más barato',
      'Abarrotes Luz',
      'Sin proveedor',
    ]);
  });

  it('se cambia cuánto comprar, a quién, y se quita', async () => {
    const app = await open('/compras');

    await app.click('Vaso grande');
    await writeQuantity(app, 'Cuánto vas a comprar', '200');
    await app.click('Don Beto');
    await app.click('Guardar');
    expect(await app.answer('PUT', '/api/admin/shopping-list/vasos')).toEqual({
      quantity: 200,
      supplierId: 'beto',
    });
    await app.answer('GET', SUPPLIES, CONTENT);

    await app.click('Queso');
    await app.click('Quitar de la lista');
    await app.answer('DELETE', '/api/admin/shopping-list/queso');
  });

  it('registra lo que se pagó aparte y lo suma al historial', async () => {
    const app = await open('/compras');
    expect(app.text).toContain('Queso, 2 bolsasAna, 26 dic, 12:30 p.m., pagada con la caja');

    await app.click('Registrar compra');
    expect(app.text).toContain('Regístrala en Mostrador → Caja.');
    await app.click('Otro lugar');
    await app.click('Vaso grande');
    await app.pressPin('100');
    await app.click('Siguiente');
    await app.pressPin('85');
    await app.click('Agregar');
    await app.click('Guardar $85');

    expect(await app.answer('POST', PURCHASES)).toMatchObject({
      supplierId: null,
      lines: [{ supplyId: 'vasos', quantity: 100, price: 85 }],
    });
    await app.answer('GET', SUPPLIES, CONTENT);
    await app.answer('GET', PURCHASES, HISTORY);
    expect(TestBed.inject(Notices).notice()?.message).toBe('Compra guardada: $85');
  });

  it('lo más viejo se pide por partes', async () => {
    const app = await AppHost.open('/administrar/insumos/compras', OWNER);
    await app.answer('GET', SUPPLIES, CONTENT);
    await app.answer('GET', PURCHASES, { ...HISTORY, hasMore: true });

    await app.click('Ver más');
    await app.answer('GET', `${PURCHASES}?before=2026-12-26T18:30:00Z`, {
      purchases: [{ ...HISTORY.purchases[0], id: 'otra', supplier: null }],
      hasMore: false,
    });

    expect(app.text).toContain('Compra de insumos');
    expect(app.text).not.toContain('Ver más');
  });
});

describe('Proveedores', () => {
  it('guarda a quién se le compra, qué días viene y qué vende', async () => {
    const app = await open('/proveedores');
    expect(app.text).toContain('Viene todos los días. 899 123 4567');
    expect(app.text).toContain('Queso, $420 por bolsa');

    await app.click('Agregar proveedor');
    await app.write('Nombre', 'Plásticos Sol');
    await app.click('Jue');
    await app.click('Lun');
    await app.click('Vaso grande');
    await app.click('Guardar');

    expect(await app.answer('POST', '/api/admin/suppliers')).toEqual({
      name: 'Plásticos Sol',
      kind: 'visits',
      address: null,
      note: null,
      contactName: null,
      phone: null,
      visitDays: [1, 4],
      supplyIds: ['vasos'],
      active: true,
    });
  });

  it('una tienda se agrega de un toque, con dónde queda y lo que conviene recordar', async () => {
    const app = await open('/proveedores');

    await app.click('Agregar proveedor');
    app.page.querySelectorAll<HTMLInputElement>('input[name="kind"]')[1].click();
    await app.settle();
    expect(app.text).not.toContain('¿Quién te atiende?');
    expect(app.text).toContain('¿Qué días vas?');
    await app.click('City Club');
    await app.write('¿Dónde queda?', 'Blvd. Hidalgo');
    await app.click('Sáb');
    const note = app.page.querySelector('textarea');
    if (note) {
      note.value = 'Socio 123';
      note.dispatchEvent(new Event('input'));
    }
    await app.settle();
    await app.click('Guardar');

    expect(await app.answer('POST', '/api/admin/suppliers')).toEqual({
      name: 'City Club',
      kind: 'store',
      address: 'Blvd. Hidalgo',
      note: 'Socio 123',
      contactName: null,
      phone: null,
      visitDays: [6],
      supplyIds: [],
      active: true,
    });
  });

  it('separa a quien viene de las tiendas a donde se va', async () => {
    const app = await open('/proveedores', {
      ...CONTENT,
      suppliers: [
        supplier('club', 'City Club', { kind: 'store', visitDays: [6], note: 'Socio 123' }),
        supplier('beto', 'Don Beto', { visitDays: [1] }),
      ],
    });

    const sections = Array.from(app.page.querySelectorAll('section'), (section) =>
      section.textContent.replace(/\s+/g, ' '),
    );
    expect(sections[0]).toContain('Vienen a tu negocio');
    expect(sections[0]).toContain('Viene lunes');
    expect(sections[1]).toContain('Tiendas a donde vas');
    expect(sections[1]).toContain('Vas sábado');
    expect(sections[1]).toContain('Socio 123');
  });

  it('sin dirección no hay mapa que abrir', () => {
    expect(mapLink(supplier('a', 'A', { kind: 'store' }))).toBeNull();
  });

  it('dice los días en orden de la semana', () => {
    expect(describeVisits(supplier('a', 'A', { visitDays: [0, 1, 4] }))).toBe(
      'Viene lunes, jueves y domingo',
    );
    expect(describeVisits(supplier('a', 'A'))).toBe('Sin día fijo');
  });

  it('el día es el de la ciudad de la tienda', () => {
    // En Reynosa todavía es sábado aunque en UTC ya sea domingo.
    expect(weekdayIn('America/Matamoros', new Date('2026-12-27T03:00:00Z'))).toBe(6);
    expect(weekdayIn('UTC', new Date('2026-12-27T03:00:00Z'))).toBe(0);
  });

  it('un número con lada de otro país se respeta', () => {
    expect(whatsappLink('+1 (956) 555-0100', 'Hola')).toBe('https://wa.me/19565550100?text=Hola');
  });
});

describe('Cantidades escritas', () => {
  const measures = measuresOf(CHEESE);

  it('usa la medida más grande que la escribe corta', () => {
    expect(entryOf(10_000, measures)).toEqual({ text: '2', measure: 'Bolsas' });
    expect(entryOf(2500, measures)).toEqual({ text: '2.5', measure: 'Kilos' });
    expect(entryOf(333, measures)).toEqual({ text: '333', measure: 'Gramos' });
    expect(entryOf(null, measures)).toEqual({ text: '', measure: 'Bolsas' });
  });

  it('lo que no es un número no cuenta', () => {
    expect(readEntry({ text: 'dos', measure: 'Kilos' }, measures)).toBeNull();
    expect(readEntry({ text: '-1', measure: 'Kilos' }, measures)).toBeNull();
    expect(readEntry({ text: '1,5', measure: 'Kilos' }, measures)).toBe(1500);
  });
});

it('quien solo vende no entra a Insumos', async () => {
  const app = await AppHost.open('/administrar/insumos', me({ person: cashier() }));

  expect(app.path).not.toContain('insumos');
});
