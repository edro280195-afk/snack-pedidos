import { TestBed } from '@angular/core/testing';
import { AdminCatalog, AdminOptionGroup, AdminProduct } from '../../api/types';
import { AppHost, cashier, me, person } from '../../testing/app-host';
import { fakeCamera, photoFile } from '../../testing/fake-camera';
import { Notices } from '../../ui/notices';

const OWNER = me({ person: person() });
const MENU = '/api/admin/catalog';
const UPLOAD = 'https://almacen.ejemplo.test/subidas/foto?firma=1';

const product = (id: string, name: string, changes: Partial<AdminProduct> = {}): AdminProduct => ({
  id,
  categoryId: 'elotes',
  name,
  basePrice: 55,
  cost: null,
  photoId: null,
  photoColor: null,
  available: true,
  active: true,
  optionGroupIds: [],
  ...changes,
});

const CATALOG: AdminCatalog = {
  photosUrl: 'https://img.ejemplo.test/b/luna',
  categories: [
    { id: 'elotes', name: 'Elotes', artKey: 'elote-en-vaso', active: true },
    { id: 'bebidas', name: 'Bebidas', artKey: 'chamoyada', active: true },
    { id: 'vieja', name: 'Temporada', artKey: 'mango', active: false },
  ],
  products: [
    product('vaso', 'Elote en vaso', { optionGroupIds: ['tamano'] }),
    product('entero', 'Elote entero', { photoId: 'foto-entero', available: false }),
    product('agua', 'Agua fresca', { categoryId: 'bebidas', basePrice: 35 }),
    product('viejo', 'Esquite de temporada', { active: false }),
  ],
  optionGroups: [
    {
      id: 'tamano',
      name: 'Tamaño',
      kind: 'choice',
      maxSelect: 1,
      active: true,
      options: [
        { id: 'chico', name: 'Chico', priceDelta: 0, isDefault: true },
        { id: 'grande', name: 'Grande', priceDelta: 25, isDefault: false },
      ],
    },
  ],
};

async function openMenu(path = '', catalog: AdminCatalog = CATALOG): Promise<AppHost> {
  const app = await AppHost.open(`/administrar/menu${path}`, OWNER);
  await app.answer('GET', MENU, catalog);
  return app;
}

/** Elige archivos en el botón que diga ese texto. */
async function pick(app: AppHost, label: string, ...files: File[]): Promise<void> {
  const field = Array.from(app.page.querySelectorAll('label'))
    .find((item) => item.textContent.includes(label))
    ?.querySelector('input');
  if (!field) {
    throw new Error(`No hay un botón "${label}".`);
  }

  Object.defineProperty(field, 'files', { value: files, configurable: true });
  field.dispatchEvent(new Event('change'));
  await app.settle();
  await app.settle();
}

/** El almacén recibe el archivo y la API lo publica. */
async function finishUpload(app: AppHost, id: string): Promise<Blob> {
  await app.answer('POST', '/api/admin/photos', { id, uploadUrl: UPLOAD });
  const upload = app.http.expectOne({ method: 'PUT', url: UPLOAD });
  expect(upload.request.withCredentials).toBe(false);
  expect(upload.request.headers.get('Content-Type')).toBe('image/webp');
  upload.flush('');
  await app.settle();
  await app.answer('POST', `/api/admin/photos/${id}/complete`, { id, color: '#ffc833' });
  return upload.request.body as Blob;
}

describe('Menú', () => {
  it('un negocio nuevo empieza con el menú de ejemplo de un toque', async () => {
    const app = await openMenu('', {
      ...CATALOG,
      categories: [],
      products: [],
      optionGroups: [],
    });
    expect(app.text).toContain('Arma tu menú');

    await app.click('Usar menú de ejemplo');
    await app.answer('POST', `${MENU}/template`);
    await app.answer('GET', MENU, CATALOG);

    expect(app.text).toContain('Elote en vaso');
  });

  it('se ve como en el Mostrador, y lo que se quitó queda aparte', async () => {
    const app = await openMenu();
    const cards = Array.from(app.page.querySelectorAll('.card')).map((card) =>
      card.textContent.replace(/\s+/g, ' ').trim(),
    );

    expect(cards).toEqual(['Elote en vaso $55', 'Elote entero $55 Agotado', 'Agua fresca $35']);
    expect(app.page.querySelector('.card img')?.getAttribute('src')).toBe(
      'arte/elote-en-vaso-480.webp',
    );
    expect(app.page.querySelector('details')?.textContent).toContain('Esquite de temporada');
    expect(app.control('Fotos').textContent).toContain('Faltan 2');
  });

  it('la foto se sube sola y el producto nuevo la lleva', async () => {
    fakeCamera();
    const app = await openMenu();

    await app.click('Agregar producto');
    await pick(app, 'Tomar foto', photoFile());
    const sent = await finishUpload(app, 'foto-nueva');
    await app.write('Nombre', ' Elote loco ');
    await app.write('Precio', '$65.50');
    await app.click('Guardar');

    expect(sent.type).toBe('image/webp');
    expect(await app.answer('POST', `${MENU}/products`, { id: 'loco' })).toEqual({
      categoryId: 'elotes',
      name: 'Elote loco',
      basePrice: 65.5,
      cost: null,
      photoId: 'foto-nueva',
      active: true,
      optionGroupIds: [],
    });
    await app.answer('GET', MENU, CATALOG);
    expect(app.page.querySelector('dialog')).toBeNull();
  });

  it('una foto que no sirve se explica y no se sube', async () => {
    fakeCamera({ width: 500 });
    const app = await openMenu();

    await app.click('Elote en vaso');
    await pick(app, 'Elegir foto', photoFile());

    expect(app.text).toContain('La foto es muy chica. Toma otra.');
    app.http.verify();
  });

  it('si salió oscura pregunta, y se puede usar', async () => {
    fakeCamera({ dark: true });
    const app = await openMenu();

    await app.click('Elote en vaso');
    await pick(app, 'Tomar foto', photoFile());
    await finishUpload(app, 'foto-nueva');

    expect(app.text).toContain('Salió oscura. ¿Tomar otra?');
    await app.click('Guardar');
    expect(await app.answer('PUT', `${MENU}/products/vaso`)).toMatchObject({
      photoId: 'foto-nueva',
      optionGroupIds: ['tamano'],
    });
    await app.answer('GET', MENU, CATALOG);
  });

  it('con el costo dice cuánto queda por cada uno', async () => {
    const app = await openMenu();
    await app.click('Elote en vaso');
    expect(app.text).not.toContain('Te quedan');
    await app.write('Costo', '$20.50');
    expect(app.text).toContain('Te quedan $34.50 por cada uno.');
    await app.write('Precio', '18');
    expect(app.text).toContain('Pierdes $2.50 por cada uno.');
    await app.write('Precio', '55');
    await app.click('Guardar');

    expect(await app.answer('PUT', `${MENU}/products/vaso`)).toMatchObject({
      basePrice: 55,
      cost: 20.5,
    });
    await app.answer('GET', MENU, CATALOG);
  });

  it('las opciones se crean desde el producto, sin perder lo que ya se escribió', async () => {
    const app = await openMenu();
    await app.click('Agregar producto');
    await app.write('Nombre', 'Elote loco');
    await app.write('Precio', '70');
    app.page.querySelectorAll<HTMLInputElement>('input[name="category"]')[1].click();

    await app.click('Nuevas opciones');
    await app.write('Nombre', 'Salsas');
    app.page.querySelectorAll<HTMLInputElement>('input[name="kind"]')[1].click();
    await app.settle();
    const [name, price] = app.page.querySelectorAll<HTMLInputElement>('.option-line .input');
    name.value = 'Valentina';
    name.dispatchEvent(new Event('input'));
    price.value = '5';
    price.dispatchEvent(new Event('input'));
    await app.settle();
    await app.click('Guardar');
    expect(await app.answer('POST', `${MENU}/option-groups`, { id: 'salsas' })).toMatchObject({
      name: 'Salsas',
      kind: 'extra',
      options: [{ id: null, name: 'Valentina', priceDelta: 5 }],
    });
    expect(TestBed.inject(Notices).notice()?.message).toContain('Falta guardar el producto');
    const salsas: AdminOptionGroup = {
      id: 'salsas',
      name: 'Salsas',
      kind: 'extra',
      maxSelect: 1,
      active: true,
      options: [{ id: 'valentina', name: 'Valentina', priceDelta: 5, isDefault: false }],
    };
    await app.answer('GET', MENU, {
      ...CATALOG,
      optionGroups: [...CATALOG.optionGroups, salsas],
    });
    expect(app.text).toContain('Valentina +$5');

    await app.click('Guardar');
    expect(await app.answer('POST', `${MENU}/products`, { id: 'loco' })).toMatchObject({
      name: 'Elote loco',
      basePrice: 70,
      categoryId: 'bebidas',
      optionGroupIds: ['salsas'],
    });
    await app.answer('GET', MENU, CATALOG);
  });

  it('unas opciones que usan varios se pueden cambiar en uno solo', async () => {
    const app = await openMenu('', {
      ...CATALOG,
      products: [
        ...CATALOG.products,
        product('loco', 'Elote loco', { optionGroupIds: ['tamano'] }),
      ],
    });
    await app.click('Elote en vaso');
    app.page.querySelector<HTMLButtonElement>('[aria-label="Cambiar Tamaño"]')?.click();
    await app.settle();
    expect(app.text).toContain('También las usa 1 producto más.');
    expect(app.text).not.toContain('Quitar del menú');

    await app.click('Solo en este');
    await app.click('Guardar');
    expect(await app.answer('POST', `${MENU}/option-groups`, { id: 'copia' })).toMatchObject({
      name: 'Tamaño',
      options: [
        { id: null, name: 'Chico', copyOf: 'chico' },
        { id: null, name: 'Grande', copyOf: 'grande' },
      ],
    });
    await app.answer('GET', MENU, CATALOG);

    await app.click('Guardar');
    expect(await app.answer('PUT', `${MENU}/products/vaso`)).toMatchObject({
      optionGroupIds: ['copia'],
    });
    await app.answer('GET', MENU, CATALOG);
  });

  it('una categoría nueva se crea desde el producto y queda elegida', async () => {
    const app = await openMenu();
    await app.click('Agua fresca');
    await app.click('Nueva categoría');
    await app.write('Nombre', 'Postres');
    await app.click('Regresar al producto');
    expect(app.text).toContain('Opciones que lleva');

    await app.click('Nueva categoría');
    await app.write('Nombre', 'Postres');
    await app.click('Guardar');
    await app.answer('POST', `${MENU}/categories`, { id: 'postres' });
    await app.answer('GET', MENU, CATALOG);
    await app.click('Guardar');

    expect(await app.answer('PUT', `${MENU}/products/agua`)).toMatchObject({
      categoryId: 'postres',
    });
    await app.answer('GET', MENU, CATALOG);
  });

  it('quitar un producto no lo borra', async () => {
    const app = await openMenu();

    await app.click('Elote entero');
    await app.click('Quitar del menú');

    expect(await app.answer('PUT', `${MENU}/products/entero`)).toMatchObject({
      active: false,
      photoId: 'foto-entero',
    });
    await app.answer('GET', MENU, CATALOG);
  });

  it('"Agotado" solo se manda si se tocó, para no borrar el que marcó otra pantalla', async () => {
    const app = await openMenu();

    await app.click('Agua fresca');
    await app.click('Guardar');
    expect(await app.answer('PUT', `${MENU}/products/agua`)).not.toHaveProperty('available');
    await app.answer('GET', MENU, CATALOG);

    await app.click('Agua fresca');
    app.page.querySelector<HTMLInputElement>('input[name="soldOut"]')?.click();
    await app.settle();
    await app.click('Guardar');
    expect(await app.answer('PUT', `${MENU}/products/agua`)).toMatchObject({ available: false });
    await app.answer('GET', MENU, CATALOG);
  });

  it('una categoría con productos dice qué hacer antes de quitarla', async () => {
    const app = await openMenu();

    app.page.querySelector<HTMLButtonElement>('[aria-label="Editar Elotes"]')?.click();
    await app.settle();

    expect(app.text).toContain('primero mueve o quita sus productos');
    expect(app.text).not.toContain('Quitar del menú');
  });

  it('agrega directo a la categoría que se tocó', async () => {
    const app = await openMenu();
    app.page.querySelector<HTMLButtonElement>('[aria-label="Agregar a Bebidas"]')?.click();
    await app.settle();

    const chosen = app.page.querySelector('input[name="category"]:checked')?.closest('label');
    expect(chosen?.textContent).toContain('Bebidas');
  });

  it('con muchos productos se busca sin fijarse en acentos, y al ordenar salen todos', async () => {
    const many = Array.from({ length: 9 }, (_, index) =>
      product(`extra-${String(index)}`, `Elote ${String(index + 1)}`),
    );
    const app = await openMenu('', {
      ...CATALOG,
      products: [
        ...CATALOG.products,
        ...many,
        product('frappe', 'Frappé', { categoryId: 'bebidas' }),
      ],
    });
    const names = (): (string | null)[] =>
      Array.from(app.page.querySelectorAll('.card strong'), (name) => name.textContent);
    const search = async (text: string): Promise<void> => {
      const field = app.page.querySelector<HTMLInputElement>('input[type="search"]');
      if (field) {
        field.value = text;
        field.dispatchEvent(new Event('input'));
      }
      await app.settle();
    };

    await search('FRAPPE');
    expect(names()).toEqual(['Frappé']);
    await search('bebida');
    expect(names()).toEqual(['Agua fresca', 'Frappé']);
    await search('pizza');
    expect(app.text).toContain('Nada se llama así.');

    await search('agua');
    await app.click('Ordenar');
    expect(names()).toHaveLength(13);
  });

  it('se ordena con flechas y se guarda junto', async () => {
    const app = await openMenu();

    await app.click('Ordenar');
    app.page.querySelector<HTMLButtonElement>('[aria-label="Elote en vaso después"]')?.click();
    app.page.querySelector<HTMLButtonElement>('[aria-label="Bajar Elotes"]')?.click();
    await app.settle();
    app.http.verify();
    await app.click('Guardar orden');

    expect(await app.answer('PUT', `${MENU}/categories/order`)).toEqual({
      ids: ['bebidas', 'elotes'],
    });
    expect(await app.answer('PUT', `${MENU}/products/order`)).toEqual({
      ids: ['agua', 'entero', 'vaso'],
    });
    await app.answer('GET', MENU, CATALOG);
    expect(app.text).toContain('Agregar producto');
  });

  it('caja no entra al menú', async () => {
    const app = await AppHost.open('/administrar/menu', me({ person: cashier() }));

    expect(app.path).toBe('/');
  });
});

describe('Opciones', () => {
  it('se leen como las verá el cliente y dicen dónde se usan', async () => {
    const app = await openMenu('/opciones');

    expect(app.text).toContain('Chico, Grande +$25');
    expect(app.text).toContain('En 1 producto');
  });

  it('quitar algo se guarda sin costo y todo se puede quitar a la vez', async () => {
    const app = await openMenu('/opciones');

    await app.click('Agregar opciones');
    const kinds = app.page.querySelectorAll<HTMLInputElement>('input[name="kind"]');
    kinds[2].click();
    await app.settle();
    await app.write('Nombre', 'Quitar');
    const options = app.page.querySelectorAll<HTMLInputElement>('.option-line .input');
    for (const [index, text] of ['Chile', 'Queso'].entries()) {
      options[index].value = text;
      options[index].dispatchEvent(new Event('input'));
    }

    await app.settle();
    expect(app.text).not.toContain('¿Cuántos pueden elegir?');
    await app.click('Guardar');

    expect(await app.answer('POST', `${MENU}/option-groups`, { id: 'quitar' })).toEqual({
      name: 'Quitar',
      kind: 'remove',
      maxSelect: 2,
      active: true,
      options: [
        { id: null, name: 'Chile', priceDelta: 0, isDefault: false },
        { id: null, name: 'Queso', priceDelta: 0, isDefault: false },
      ],
    });
    await app.answer('GET', MENU, CATALOG);
  });

  it('editar conserva cada opción y su costo', async () => {
    const app = await openMenu('/opciones');

    await app.click('Tamaño');
    await app.click('Agregar otra');
    app.page.querySelectorAll<HTMLInputElement>('input[name="default"]')[1].click();
    await app.settle();
    await app.click('Guardar');

    expect(await app.answer('PUT', `${MENU}/option-groups/tamano`)).toMatchObject({
      options: [
        { id: 'chico', name: 'Chico', priceDelta: 0, isDefault: false },
        { id: 'grande', name: 'Grande', priceDelta: 25, isDefault: true },
      ],
    });
    await app.answer('GET', MENU, CATALOG);
  });
});

describe('Fotos en grupo', () => {
  it('se toca a qué producto va cada una sin esperar a que suba', async () => {
    fakeCamera();
    const app = await openMenu('/fotos');
    expect(app.text).toContain('Te faltan 2');

    await pick(app, 'Elegir fotos', photoFile('1.jpg'), photoFile('2.jpg'));
    expect(app.text).toContain('Siguen 1');
    await app.click('Elote en vaso');

    // Todavía no sube, y ya se puede seguir con la otra.
    expect(app.text).toContain('Te falta 1');
    expect(app.text).toContain('Guardando…');
    const [first, second] = app.http.match((call) => call.url.endsWith('/api/admin/photos'));
    first.flush({ id: 'foto-1', uploadUrl: UPLOAD });
    await app.settle();
    app.http.expectOne(UPLOAD).flush('');
    await app.settle();
    await app.answer('POST', '/api/admin/photos/foto-1/complete', { id: 'foto-1', color: '#fff' });
    expect(await app.answer('PUT', `${MENU}/products/vaso/photo`)).toEqual({ photoId: 'foto-1' });
    await app.answer('GET', MENU, CATALOG);

    expect(app.text).toContain('Lista');
    expect(second.cancelled).toBe(false);
  });

  it('las tarjetas no cambian de lugar al guardarse', async () => {
    fakeCamera();
    const app = await openMenu('/fotos');
    const names = (): (string | null)[] =>
      Array.from(app.page.querySelectorAll('.card strong')).map((name) => name.textContent);
    expect(names()).toEqual(['Elote en vaso', 'Agua fresca', 'Elote entero']);

    await pick(app, 'Elegir fotos', photoFile());
    await app.click('Elote en vaso');
    await finishUpload(app, 'foto-1');
    await app.answer('PUT', `${MENU}/products/vaso/photo`);
    await app.answer('GET', MENU, {
      ...CATALOG,
      products: CATALOG.products.map((item) =>
        item.id === 'vaso' ? { ...item, photoId: 'foto-1' } : item,
      ),
    });

    expect(names()).toEqual(['Elote en vaso', 'Agua fresca', 'Elote entero']);
  });

  it('si una falla se repite con un toque, sin volver a elegirla', async () => {
    fakeCamera();
    const app = await openMenu('/fotos');

    await pick(app, 'Elegir fotos', photoFile());
    await app.click('Agua fresca');
    await app.reject('POST', '/api/admin/photos', 500, 'unexpected', 'Algo falló.');
    expect(app.text).toContain('Falló. Toca para repetir');

    await app.click('Agua fresca');
    await finishUpload(app, 'foto-1');
    await app.answer('PUT', `${MENU}/products/agua/photo`);
    await app.answer('GET', MENU, CATALOG);
    expect(app.text).toContain('Lista');
  });

  it('lo que no es foto se avisa y lo demás sigue', async () => {
    fakeCamera();
    const app = await openMenu('/fotos');

    await pick(app, 'Elegir fotos', photoFile('nota.txt', 'text/plain'), photoFile());

    expect(app.text).toContain('No pudimos abrir ese archivo');
    expect(app.text).toContain('¿De qué producto es?');
  });
});
