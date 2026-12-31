import { TestBed } from '@angular/core/testing';
import { CustomerHost, EXAMPLE_ORDER, examplePage, examplePickup } from '../testing/customer-host';
import { exampleList, exampleStore, exampleStorePage } from '../testing/example-store';

const LAS_FUENTES = {
  title: 'Las Fuentes',
  detail: 'Reynosa, Tamaulipas',
  latitude: 26.0641,
  longitude: -98.2673,
};
const answer = (body: object): { status: number; body: object } => ({ status: 200, body });

/** El celular está en el centro de Monterrey, a unos pasos de la tienda. Lo que regresa es para moverlo. */
function fakePhone(
  answers: 'yes' | 'no',
  permission: PermissionState = 'prompt',
): { latitude: number; longitude: number } {
  const coords = { latitude: 25.672481, longitude: -100.309812 };
  vi.stubGlobal(
    'navigator',
    Object.assign(Object.create(navigator) as Navigator, {
      permissions: { query: () => Promise.resolve({ state: permission }) },
      geolocation: {
        getCurrentPosition: (
          found: (position: { coords: { latitude: number; longitude: number } }) => void,
          failed: () => void,
        ) => {
          if (answers === 'yes') {
            found({ coords: { ...coords } });
          } else {
            failed();
          }
        },
      },
    }),
  );
  return coords;
}

const LUNA = exampleStore();
const PAPAS = exampleStore({
  slug: 'papas-sol',
  name: 'Papas Sol',
  latitude: 25.69,
  longitude: -100.33,
  attending: false,
});
const PINS = [LUNA, PAPAS].map(({ slug, name, latitude, longitude, attending }) => ({
  slug,
  name,
  latitude,
  longitude,
  attending,
}));

const withStores = (host: CustomerHost): void => {
  host.answers.set('POST /places', answer([LAS_FUENTES]));
  host.answers.set('GET /stores/map', answer(PINS));
  host.answers.set('GET /stores', answer(exampleList([PAPAS, LUNA])));
};

/** Quien ya escribió su dirección la última vez que entró. */
const inMonterrey = (): void => {
  localStorage.setItem(
    'zona',
    JSON.stringify({ name: 'Barrio Antiguo', latitude: 25.6694, longitude: -100.3098 }),
  );
};
const NEAR = 'latitude=25.67&longitude=-100.31';
const asked = (host: CustomerHost, start: string): readonly string[] =>
  host.calls.map(({ path }) => path).filter((path) => path.startsWith(start));
const sections = (host: CustomerHost): readonly string[] =>
  [...host.element.querySelectorAll('main section')].map((section) =>
    section.textContent.replace(/\s+/g, ' ').trim(),
  );

describe('Portada', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('la primera vez pregunta dónde está antes de enseñar tiendas', async () => {
    fakePhone('yes');
    const host = await CustomerHost.open('/', withStores);
    expect(host.text).toContain('Antojos cerca de ti');
    expect(asked(host, '/stores')).toEqual([]);

    await host.tap('Usar mi ubicación');
    expect(host.text).toContain('Cerca de Monterrey');
    expect(host.text).toContain('Elotes Luna');
    expect(host.text).toContain('a 350 m');
    expect(asked(host, '/stores')).toEqual([`/stores?${NEAR}`]);
    expect(localStorage.getItem('zona')).toBe('cerca');
  });

  it('las abiertas van primero y las demás aparte', async () => {
    inMonterrey();
    const host = await CustomerHost.open('/', withStores);
    const [open, closed] = sections(host);
    expect(open).toMatch(/^Abiertas ahora.*Elotes Luna/);
    expect(closed).toMatch(/^Cerradas ahorita.*Papas Sol/);
    expect(host.text).toContain('Desde $25');
  });

  it('si el celular no da la ubicación, escribe su dirección y se recuerda', async () => {
    fakePhone('no');
    const host = await CustomerHost.open('/', withStores);
    await host.tap('Usar mi ubicación');
    expect(host.text).toContain('Escribe tu dirección.');
    await host.write('#address', 'las fuentes reynosa');
    expect(host.callsTo('POST', '/places')).toEqual([{ text: 'las fuentes reynosa' }]);
    await host.tap('Las Fuentes');
    expect(host.element.querySelector('al-sheet')).toBeNull();
    expect(host.text).toContain('Cerca de Las Fuentes');
    expect(asked(host, '/stores')).toEqual(['/stores?latitude=26.06&longitude=-98.27']);

    TestBed.resetTestingModule();
    const again = await CustomerHost.open('/', withStores);
    expect(again.text).toContain('Cerca de Las Fuentes');
  });

  it('quien ya dijo que cerca, la siguiente vez entra directo', async () => {
    localStorage.setItem('zona', 'cerca');
    fakePhone('yes', 'granted');
    expect((await CustomerHost.open('/', withStores)).text).toContain('Cerca de Monterrey');

    TestBed.resetTestingModule();
    fakePhone('yes', 'denied');
    expect((await CustomerHost.open('/', withStores)).text).toContain('Usar mi ubicación');
  });

  it('si se mueve con la app abierta, ve lo que le queda cerca ahora', async () => {
    localStorage.setItem('zona', 'cerca');
    const phone = fakePhone('yes', 'granted');
    const host = await CustomerHost.open('/', withStores);
    await host.visit('/elotes-luna');
    phone.latitude += 0.001; // Unos pasos no cambian nada.
    await host.visit('/');
    expect(asked(host, '/stores').at(-1)).toBe(`/stores?${NEAR}`);

    await host.visit('/elotes-luna');
    phone.latitude += 0.1;
    await host.visit('/');
    expect(asked(host, '/stores').at(-1)).toBe('/stores?latitude=25.77&longitude=-100.31');
  });

  it('la dirección que escribió no se mueve aunque el celular sí', async () => {
    inMonterrey();
    fakePhone('yes', 'granted').latitude += 1;
    const host = await CustomerHost.open('/', withStores);
    await host.visit('/elotes-luna');
    await host.visit('/');
    expect(host.text).toContain('Cerca de Barrio Antiguo');
    expect(new Set(asked(host, '/stores'))).toEqual(new Set([`/stores?${NEAR}`]));
  });

  it('se cambia desde arriba, y salen primero las direcciones de su ciudad', async () => {
    inMonterrey();
    const host = await CustomerHost.open('/', withStores);
    await host.tap('Cerca de Barrio Antiguo');
    await host.write('#address', 'las fuentes');
    expect(host.callsTo('POST', '/places')).toEqual([
      { text: 'las fuentes', latitude: 25.67, longitude: -100.31 },
    ]);
    await host.tap('Las Fuentes');
    expect(host.text).toContain('Cerca de Las Fuentes');
    expect(host.element.querySelector('al-sheet')).toBeNull();
  });

  it('si no encuentra la dirección o el buscador no contesta, lo dice', async () => {
    const host = await CustomerHost.open('/', (it) => {
      it.answers.set('POST /places', answer([]));
    });
    await host.tap('Escribir mi dirección');
    await host.write('#address', 'ca');
    expect(host.callsTo('POST', '/places')).toEqual([]);
    await host.write('#address', 'calle inventada');
    expect(host.text).toContain('No la encontramos');

    host.answers.set('POST /places', { status: 503, body: { title: 'El buscador no contestó' } });
    await host.write('#address', 'calle inventada 5');
    expect(host.text).toContain('El buscador no contestó');
  });

  it('donde no hay tiendas lo dice, sin mandar a nadie a otra ciudad', async () => {
    fakePhone('yes');
    const host = await CustomerHost.open('/', (it) => {
      it.answers.set('GET /stores?latitude=26.06', answer(exampleList([LUNA])));
      withStores(it);
      it.answers.set('GET /stores', answer(exampleList([], { cravings: [] })));
    });
    await host.tap('Usar mi ubicación');
    expect(host.text).toContain('Cerca de ti');
    expect(host.text).toContain('Todavía no llegamos a tu zona');
    expect(host.button('Ver mapa')).toBeUndefined();
    await host.tap('Buscar en otra dirección');
    await host.write('#address', 'las fuentes');
    await host.tap('Las Fuentes');
    expect(host.text).toContain('Elotes Luna');
  });

  it('busca un antojo y dice quién lo tiene', async () => {
    inMonterrey();
    const host = await CustomerHost.open('/', (it) => {
      it.answers.set(
        `GET /stores?${NEAR}&text=elote`,
        answer({ ...exampleList([LUNA]), stores: [{ store: LUNA, matches: ['Elote en vaso'] }] }),
      );
      it.answers.set(`GET /stores?${NEAR}&text=sushi`, answer(exampleList([], { inZone: 2 })));
      withStores(it);
    });
    await host.write('input[type=search]', 'elote');
    expect(host.text).toContain('Tiene Elote en vaso');
    expect(host.text).not.toContain('Papas Sol');

    await host.write('input[type=search]', 'sushi');
    expect(host.text).toContain('Nadie por aquí tiene "sushi"');
    await host.tap('Ver todas las tiendas');
    expect(host.text).toContain('Papas Sol');
    expect(host.element.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe('');
  });

  it('un antojo se filtra con un toque y se quita con otro', async () => {
    inMonterrey();
    const host = await CustomerHost.open('/', withStores);
    await host.tap('Papas');
    expect(asked(host, '/stores').at(-1)).toContain('&craving=papas');
    expect(host.button('Papas')?.getAttribute('aria-pressed')).toBe('true');
    await host.tap('Papas');
    expect(asked(host, '/stores').at(-1)).not.toContain('craving');
  });

  it('trae más tiendas sin perder las que ya se veían', async () => {
    inMonterrey();
    const host = await CustomerHost.open('/', (it) => {
      it.answers.set(`GET /stores?${NEAR}&skip=20`, answer(exampleList([PAPAS], { total: 21 })));
      withStores(it);
      it.answers.set('GET /stores', answer(exampleList([LUNA], { total: 21 })));
    });
    await host.tap('Ver más tiendas');
    expect(host.text).toContain('Elotes Luna');
    expect(host.text).toContain('Papas Sol');
    expect(host.button('Ver más tiendas')).toBeUndefined();
  });

  it('en el mapa, el pin que se toca queda elegido con su tarjeta', async () => {
    fakePhone('yes');
    const far = exampleStore({ slug: 'nachos-sur', name: 'Nachos Sur', latitude: 25.4 });
    const host = await CustomerHost.open('/', (it) => {
      withStores(it);
      it.answers.set('GET /stores/map', answer([...PINS, { ...PINS[0], slug: 'nachos-sur' }]));
      it.answers.set('GET /nachos-sur/store', answer(exampleStorePage({ store: far })));
    });
    await host.tap('Usar mi ubicación');
    await host.tap('Ver mapa');
    expect(host.url).toBe('/?ver=mapa');
    const here = { latitude: 25.672481, longitude: -100.309812 };
    const [map] = host.map.opened;
    expect(map).toMatchObject({ center: here, still: false }); // La persona, siempre en medio.
    expect(host.map.you).toEqual(here);
    expect(asked(host, '/stores/map')).toEqual([`/stores/map?${NEAR}`]);
    expect(host.map.pins.map(({ id, quiet }) => [id, quiet])).toEqual([
      ['elotes-luna', false],
      ['papas-sol', true],
      ['nachos-sur', false],
    ]);

    // Una que no venía en la lista también saca su tarjeta.
    map.picked('nachos-sur');
    await host.settle();
    expect(host.map.pins.find(({ chosen }) => chosen)?.id).toBe('nachos-sur');
    expect(
      [...host.element.querySelectorAll('app-store-map h3')].map((name) => name.textContent),
    ).toContain('Nachos Sur');

    await host.tap('Ver lista');
    await host.goneBack();
    expect(host.url).toBe('/');
    expect(host.map.closed).toBe(1);
  });

  it('al regresar de una tienda todo sigue como estaba, sin volver a cargar', async () => {
    inMonterrey();
    const host = await CustomerHost.open('/', withStores);
    await host.tap('Papas');
    await host.visit('/elotes-luna');
    await host.visit('/');
    expect(host.button('Papas')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.text).toContain('Elotes Luna');
  });

  it('una tienda que ya se vio en la lista abre al instante', async () => {
    inMonterrey();
    const host = await CustomerHost.open('/', withStores);
    host.network = 'down';
    await host.visit('/elotes-luna');
    expect(host.element.querySelector('h1')?.textContent).toBe('Elotes Luna');
    expect(host.text).toContain('Sin internet');
    host.network = 'ok';
    host.answers.set('GET /elotes-luna/store', answer(exampleStorePage()));
    await host.tap('Reintentar');
    expect(host.text).toContain('pídelo en el mostrador');
  });

  it('sin internet deja reintentar', async () => {
    inMonterrey();
    const host = await CustomerHost.open('/', (it) => {
      withStores(it);
      it.network = 'down';
    });
    expect(host.text).toContain('Sin internet');
    host.network = 'ok';
    await host.tap('Reintentar');
    expect(host.text).toContain('Elotes Luna');
  });
});

describe('Tus pedidos en la portada', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    inMonterrey();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function seeOrder(business: string, token: string): Promise<void> {
    await CustomerHost.open(`/${business}/p/${token}`);
    TestBed.resetTestingModule();
  }

  it('enseña los de todas las tiendas que sigan en curso', async () => {
    await seeOrder('elotes-luna', 'enlace-12');
    await seeOrder('papas-sol', 'enlace-40');
    await seeOrder('tostilocos', 'enlace-7');
    const host = await CustomerHost.open('/', (it) => {
      withStores(it);
      it.answers.set(
        'GET /papas-sol/orders',
        answer(examplePage({ order: { ...EXAMPLE_ORDER, folio: 40, status: 'ready', ahead: 0 } })),
      );
      it.answers.set(
        'GET /tostilocos/orders',
        answer(examplePage({ order: { ...EXAMPLE_ORDER, folio: 7, status: 'delivered' } })),
      );
    });
    expect(host.text).toContain('Tus pedidos');
    expect(host.text).toContain('4 van antes que tú');
    expect(host.text).toContain('¡Antojo listo!');
    expect(host.element.querySelectorAll('app-order-tile')).toHaveLength(2);
  });

  it('uno que la tienda no ha contestado también está en curso', async () => {
    await seeOrder('elotes-luna', 'enlace-12');
    const host = await CustomerHost.open('/', (it) => {
      withStores(it);
      it.page = examplePage({ order: null, pickup: examplePickup() });
    });
    expect(host.element.querySelector('app-order-tile')?.textContent).toContain(
      'Esperando que lo acepten',
    );
  });

  it('desde el icono, con un solo pedido en curso lo abre', async () => {
    await seeOrder('elotes-luna', 'enlace-12');
    const host = await CustomerHost.open('/?desde=icono', withStores);
    expect(host.url).toBe('/elotes-luna/p/enlace-12');
  });

  it('desde el icono y sin nada pendiente enseña las tiendas', async () => {
    await seeOrder('elotes-luna', 'enlace-12');
    const host = await CustomerHost.open('/?desde=icono', (it) => {
      withStores(it);
      it.answers.set('GET /elotes-luna/orders', { status: 404, body: null });
    });
    expect(host.url).toBe('/?desde=icono');
    expect(host.text).toContain('Abiertas ahora');
    expect(localStorage.getItem('ultimo-pedido:elotes-luna')).toBeNull();
  });

  it('el icono de iPhone se une con Safari y abre el pedido más nuevo de esa tienda', async () => {
    const icon = '/?tienda=elotes-luna&pedido=enlace-12&enlace=codigo';
    const host = await CustomerHost.open(icon, (it) => {
      it.answers.set('GET /elotes-luna/latest', answer({ token: 'enlace-20' }));
    });
    expect(host.callsTo('POST', '/elotes-luna/visitor')).toEqual([{ code: 'codigo' }]);
    expect(host.url).toBe('/elotes-luna/p/enlace-20');

    TestBed.resetTestingModule();
    const again = await CustomerHost.open(icon, (it) => {
      it.answers.set('GET /elotes-luna/latest', { status: 404, body: null });
    });
    expect(again.callsTo('POST', '/elotes-luna/visitor')).toEqual([]);
    expect(again.url).toBe('/elotes-luna/p/enlace-20');
  });
});
