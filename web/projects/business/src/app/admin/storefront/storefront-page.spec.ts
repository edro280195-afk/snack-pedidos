import { Storefront, StorefrontView } from '../../api/types';
import { AppHost, device, me, person } from '../../testing/app-host';
import { fakeCamera, photoFile } from '../../testing/fake-camera';
import { FoundPlace } from '../place/place.types';

const OWNER = me({ device: device('admin'), person: person() });
const STORE: Storefront = {
  listed: true,
  address: 'Hidalgo 120, Centro',
  state: 'Nuevo León',
  city: 'Monterrey',
  latitude: 25.669412,
  longitude: -100.309812,
  phone: null,
  coverId: null,
  takesOrders: false,
};
const PHOTOS = 'https://fotos.ejemplo.test/b/luna';
const UPLOAD_URL = 'https://subidas.ejemplo.test/portada';
const PLACE: FoundPlace = {
  title: 'Boulevard Hidalgo 500',
  detail: 'Reynosa, Tamaulipas',
  address: 'Boulevard Hidalgo 500',
  city: 'Reynosa',
  state: 'Tamaulipas',
  latitude: 26.071,
  longitude: -98.291,
  kind: 'street',
};
const view = (changes: Partial<StorefrontView> = {}): StorefrontView => ({
  store: STORE,
  visibility: 'visible',
  path: '/elotes-luna',
  states: ['Nuevo León', 'Tamaulipas'],
  photosUrl: PHOTOS,
  ...changes,
});

describe('Aparecer en Antojo Listo', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'geolocation');
  });

  async function open(answer: StorefrontView): Promise<AppHost> {
    const app = await AppHost.open('/administrar/ajustes/aparecer', OWNER);
    await app.answer('GET', '/api/admin/storefront', answer);
    return app;
  }

  async function write(app: AppHost, name: string, value: string): Promise<void> {
    const field = app.page.querySelector<HTMLInputElement | HTMLSelectElement>(name);
    if (field === null) {
      throw new Error(`No hay campo ${name}`);
    }

    field.value = value;
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input'));
    await app.settle();
  }

  function enter(app: AppHost): void {
    app.page
      .querySelector('#place-search')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
  }

  it('empieza apagado y manda justo lo que escribió el dueño', async () => {
    const app = await open(view({ store: null, visibility: 'off' }));
    expect(app.text).toContain('Tu negocio no aparece');
    expect(app.control('Guardar').hasAttribute('disabled')).toBe(true);

    app.page.querySelector<HTMLInputElement>('input[name=listed]')?.click();
    await write(app, 'input[name=address]', STORE.address);
    await write(app, 'input[name=city]', STORE.city);
    await write(app, 'select[name=state]', STORE.state);
    expect(app.text).toContain('Ponerlo en el mapa');
    await write(app, '#place-search', 'https://www.google.com/maps?q=25.669412,-100.309812');
    enter(app);
    await app.settle();
    await app.click('Aquí es');
    await app.answer('GET', '/api/admin/places/at?latitude=25.669412&longitude=-100.309812', null);
    expect(app.text).toContain('Mover el pin');
    await app.click('Guardar');

    expect(await app.answer('PUT', '/api/admin/storefront', view())).toEqual(STORE);
    expect(app.text).toContain('ya aparece en Antojo Listo');
    expect(app.control('Guardar').hasAttribute('disabled')).toBe(true);
  });

  it('para recibir pedidos primero hay que aparecer', async () => {
    const app = await open(view({ store: { ...STORE, listed: false } }));
    const takes = (): HTMLInputElement | null =>
      app.page.querySelector<HTMLInputElement>('input[name=takesOrders]');
    expect(takes()?.disabled).toBe(true);
    expect(app.text).toContain('Primero enciende que la gente encuentre tu negocio');

    app.page.querySelector<HTMLInputElement>('input[name=listed]')?.click();
    await app.settle();
    expect(takes()?.disabled).toBe(false);
    takes()?.click();
    await app.settle();
    await app.click('Guardar');
    expect(await app.answer('PUT', '/api/admin/storefront', view())).toEqual({
      ...STORE,
      takesOrders: true,
    });
  });

  it('enseña a los clientes bloqueados y los vuelve a recibir', async () => {
    const app = await open(view());
    await app.answer('GET', '/api/admin/storefront/blocked', [
      { id: 'uno', name: 'Luis', blockedAt: '2026-12-27T01:10:00Z', blockedBy: 'Caro' },
    ]);
    expect(app.text).toContain('Clientes bloqueados');
    expect(app.text).toMatch(/Luis\s*Caro, /);
    await app.click('Volver a recibir');
    await app.answer('DELETE', '/api/admin/storefront/blocked/uno', null);
    await app.answer('GET', '/api/admin/storefront/blocked', []);
    expect(app.text).not.toContain('Clientes bloqueados');
  });

  it('usa la ubicación del equipo con un toque', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (
          found: (at: { coords: { latitude: number; longitude: number } }) => void,
        ) => {
          found({ coords: { latitude: 25.66941234, longitude: -100.30981234 } });
        },
      },
    });
    const app = await open(view({ store: { ...STORE, latitude: null, longitude: null } }));
    await app.click('Estoy aquí ahora');
    await app.click('Aquí es');
    await app.answer('GET', '/api/admin/places/at?latitude=25.669412&longitude=-100.309812', {
      ...PLACE,
      address: 'Otra calle',
      city: 'Otra ciudad',
    });
    await app.click('Guardar');
    expect(await app.answer('PUT', '/api/admin/storefront', view())).toEqual(STORE);
  });

  it('se busca, se deja el pin en la puerta y la dirección se llena sola', async () => {
    const app = await open(view());
    await write(app, '#place-search', 'Boulevard Hidalgo 500 Reynosa');
    enter(app);
    await app.answer('GET', '/api/admin/places?text=Boulevard%20Hidalgo%20500%20Reynosa', [PLACE]);
    await app.click('Boulevard Hidalgo 500 Reynosa, Tamaulipas');
    expect(app.map.opened.at(-1)).toMatchObject({ center: PLACE, zoom: 17, still: false });

    // Desde lejos el pin tapa cuadras enteras: primero hay que acercarse.
    app.map.move({ latitude: 26, longitude: -98 }, 2);
    await app.settle();
    expect(app.control('Acerca más el mapa').hasAttribute('disabled')).toBe(true);
    app.map.move({ latitude: 26.07151234, longitude: -98.29161234 });
    await app.settle();
    await app.click('Aquí es');
    await app.click('Guardar');

    expect(await app.answer('PUT', '/api/admin/storefront', view())).toEqual({
      ...STORE,
      address: 'Boulevard Hidalgo 500',
      city: 'Reynosa',
      state: 'Tamaulipas',
      latitude: 26.071512,
      longitude: -98.291612,
    });
  });

  it('dice qué hacer cuando no lo encuentra o el buscador falla', async () => {
    const app = await open(view());
    await write(app, '#place-search', 'Calle que no existe');
    enter(app);
    await app.answer('GET', '/api/admin/places?text=Calle%20que%20no%20existe', []);
    expect(app.text).toContain('Busca la colonia o la ciudad');
    await write(app, '#place-search', 'https://maps.app.goo.gl/abcd1234');
    enter(app);
    await app.settle();
    expect(app.text).toContain('Ese enlace no trae el punto');
  });

  it('sin mapa también se puede guardar el punto encontrado', async () => {
    const app = await open(view());
    app.map.works = false;
    await write(app, '#place-search', '26.0712, -98.2912');
    enter(app);
    await app.settle();
    await app.click('Aquí es');
    await app.answer('GET', '/api/admin/places/at?latitude=26.0712&longitude=-98.2912', null);
    await app.click('Guardar');
    expect(await app.answer('PUT', '/api/admin/storefront', view())).toMatchObject({
      address: STORE.address,
      latitude: 26.0712,
      longitude: -98.2912,
    });
  });

  it('la portada se sube al elegirla, queda puesta al guardar y se puede quitar', async () => {
    fakeCamera();
    const app = await open(view());
    expect(app.text).toContain('Sin portada enseñamos tus productos');

    const field = app.page.querySelector<HTMLInputElement>('input[type=file]:not([capture])');
    Object.defineProperty(field, 'files', { value: [photoFile()] });
    field?.dispatchEvent(new Event('change'));
    await app.settle();
    await app.answer('POST', '/api/admin/photos', { id: 'portada', uploadUrl: UPLOAD_URL });
    expect(app.text).toContain('Subiendo la foto…');
    app.http.expectOne({ method: 'PUT', url: UPLOAD_URL }).flush('');
    await app.settle();
    await app.answer('POST', '/api/admin/photos/portada/complete', {
      id: 'portada',
      color: '#fff',
    });
    expect(app.page.querySelector<HTMLImageElement>('img[alt="Tu portada"]')?.src).toBe(
      `${PHOTOS}/portada-wide-640.webp`,
    );

    await app.click('Guardar');
    const store = { ...STORE, coverId: 'portada' };
    expect(await app.answer('PUT', '/api/admin/storefront', view({ store }))).toEqual(store);
    await app.click('Quitar portada');
    await app.click('Guardar');
    expect(await app.answer('PUT', '/api/admin/storefront', view())).toEqual(STORE);
  });

  it('dice por qué no aparece aunque esté encendido', async () => {
    expect((await open(view({ visibility: 'practice' }))).text).toContain(
      'cuando termines la práctica',
    );
  });
});
