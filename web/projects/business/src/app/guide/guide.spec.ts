import {
  AdminCatalog,
  AdminProduct,
  MePlan,
  OpeningHours,
  PlanView,
  SettingsView,
} from '../api/types';
import { AppHost, device, manager, me, person } from '../testing/app-host';

const PLAN: MePlan = {
  status: 'practice',
  lastDay: null,
  pausesOn: null,
  endsSoon: false,
  onboardingStep: 0,
};
const VIEW: PlanView = {
  status: 'practice',
  isPractice: true,
  lastDay: null,
  pausesOn: null,
  paidUntil: null,
  monthlyPrice: 299,
  trialDays: 15,
  graceDays: 5,
  hasSamplePrices: true,
  hasProducts: true,
  hasOpenDay: false,
};
const SETTINGS: SettingsView = {
  photosUrl: 'https://fotos.ejemplo.test/luna',
  settings: {
    name: 'Elotes Luna',
    pinEnabled: true,
    cashierCanRefund: false,
    cashierSeesDifference: true,
    allowCustomerAddons: true,
    showNamesOnTv: true,
    logoId: null,
  },
};
const HOURS: OpeningHours = { today: '2026-12-26', week: [], specialDays: [] };
const ELOTE: AdminProduct = {
  id: 'elote',
  categoryId: 'elotes',
  name: 'Elote entero',
  basePrice: 45,
  cost: null,
  photoId: null,
  photoColor: null,
  available: true,
  active: true,
  optionGroupIds: ['tamano', 'sin'],
};
const CATALOG: AdminCatalog = {
  photosUrl: '',
  categories: [{ id: 'elotes', name: 'Elotes', artKey: 'elote-en-vaso', active: true }],
  products: [ELOTE],
  optionGroups: [
    {
      id: 'tamano',
      name: 'Extras',
      kind: 'extra',
      maxSelect: 3,
      active: true,
      options: [{ id: 'queso', name: 'Queso', priceDelta: 10, isDefault: false }],
    },
    {
      id: 'sin',
      name: 'Quitar',
      kind: 'remove',
      maxSelect: 3,
      active: true,
      options: [{ id: 'sin-chile', name: 'Sin chile', priceDelta: 0, isDefault: false }],
    },
  ],
};
const NEW_MENU: AdminCatalog = { photosUrl: '', categories: [], products: [], optionGroups: [] };

const at = (onboardingStep: number, changes = {}) =>
  me({ person: person(), plan: { ...PLAN, onboardingStep }, ...changes });

/** La app anota hasta dónde llegó y vuelve a leer la sesión. */
async function answerProgress(app: AppHost, step: number): Promise<void> {
  const sent = await app.answer('PUT', '/api/admin/plan/onboarding');
  expect(sent).toEqual({ step });
  await app.answer('GET', '/api/auth/me', at(step));
}

async function openMenu(catalog: AdminCatalog, plan = VIEW): Promise<AppHost> {
  const app = await AppHost.open('/empezar/menu', at(2));
  await app.answer('GET', '/api/admin/catalog', catalog);
  await app.answer('GET', '/api/admin/plan', plan);
  return app;
}

describe('Arranque guiado', () => {
  it('lleva de la mano al dueño nuevo, y anota cada paso', async () => {
    const app = await AppHost.open('/entrar', at(0));
    expect(app.path).toBe('/empezar/negocio');
    expect(app.text).toContain('Paso 1 de 6');
    expect(() => app.control('Atrás')).toThrow();
    await app.answer('GET', '/api/admin/settings', SETTINGS);
    await answerProgress(app, 1);
    await app.answer('GET', '/api/admin/hours', HOURS);
    // Un solo título: el del paso.
    expect(app.page.querySelectorAll('h1')).toHaveLength(1);

    await app.click('Siguiente');
    expect(app.path).toBe('/empezar/menu');
    await answerProgress(app, 2);
  });

  it('regresar a un paso anterior no borra lo avanzado', async () => {
    const app = await AppHost.open('/empezar/pin', at(5));
    await app.click('Atrás');

    expect(app.path).toBe('/empezar/equipo');
    app.http.expectNone((call) => call.url.endsWith('/onboarding'));
  });

  it('guarda el nombre al terminar de escribirlo', async () => {
    const app = await AppHost.open('/empezar/negocio', at(1));
    await app.answer('GET', '/api/admin/settings', SETTINGS);
    await app.answer('GET', '/api/admin/hours', HOURS);
    await app.write('Nombre del negocio', 'Elotes Sol');
    app.http.expectNone((call) => call.method === 'PUT');

    app.page.querySelector('input')?.dispatchEvent(new Event('blur'));
    await app.settle();

    expect(await app.answer('PUT', '/api/admin/settings')).toEqual({
      ...SETTINGS.settings,
      name: 'Elotes Sol',
    });
  });

  it('el menú de ejemplo se revisa en una sola lista antes de cobrar con él', async () => {
    const app = await openMenu(NEW_MENU);
    await app.click('Menú de ejemplo');
    await app.answer('POST', '/api/admin/catalog/template');
    await app.answer('GET', '/api/admin/catalog', CATALOG);
    await app.answer('GET', '/api/admin/plan', VIEW);
    expect(app.text).toContain('Estos precios son de ejemplo');
    expect(app.text).toContain('Queso');
    expect(app.text).not.toContain('Sin chile');

    await app.write('Elote entero', 'caro');
    expect(app.text).toContain('Revisa los precios marcados');
    expect(app.control('Sí, son mis precios').hasAttribute('disabled')).toBe(true);

    await app.write('Elote entero', '$52.50');
    app.page.querySelector('form')?.requestSubmit();
    await app.settle();

    expect(await app.answer('PUT', '/api/admin/plan/prices')).toEqual({
      products: [{ id: 'elote', price: 52.5 }],
      options: [{ id: 'queso', price: 10 }],
    });
    const priced = { ...CATALOG, products: [{ ...ELOTE, basePrice: 52.5 }] };
    await app.answer('GET', '/api/admin/catalog', priced);
    await app.answer('GET', '/api/admin/plan', { ...VIEW, hasSamplePrices: false });
    expect(app.text).not.toContain('de ejemplo');
    expect(() => app.control('Guardar precios')).toThrow();
  });

  it('no pierde los precios de quien sigue sin guardarlos', async () => {
    const app = await openMenu(CATALOG);
    await app.write('Elote entero', '50');
    app.control('Siguiente').click();
    await app.waitForSheet();
    expect(app.path).toBe('/empezar/menu');

    app.control('Guardar').click();
    await app.answerGuard('/api/admin/plan/prices', {});
    await app.settle();

    expect(app.path).toBe('/empezar/fotos');
  });

  it('en blanco se arma ahí mismo, sin salir del arranque', async () => {
    const app = await openMenu(NEW_MENU, { ...VIEW, hasProducts: false, hasSamplePrices: false });
    await app.click('Empezar en blanco');

    expect(app.page.querySelector('dialog')?.textContent).toContain('Agregar categoría');
  });

  it('el PIN se puede dejar para después', async () => {
    const withoutPin = at(5, { person: person({ hasPin: false }) });
    const app = await AppHost.open('/empezar/pin', withoutPin);
    await app.pressPin('4827');
    await app.pressPin('4827');
    expect(await app.answer('PUT', '/api/auth/my-pin')).toEqual({ pin: '4827' });
    await app.answer('GET', '/api/auth/me', at(5));

    expect(app.text).toContain('Ya tienes tu PIN');
  });

  it('al terminar queda listo para practicar y ya no vuelve a aparecer', async () => {
    const app = await AppHost.open('/empezar/pantallas', at(6));
    await app.answer('GET', '/api/admin/devices', []);
    app.control('Terminar').click();
    await app.settle();
    await answerProgress(app, 7);

    expect(app.path).toBe('/');
    expect(app.text).not.toContain('Prepara tu tienda');
  });

  it('vincular la tableta cierra la sesión: antes se da por terminado', async () => {
    const app = await AppHost.open('/empezar/pantallas', at(6));
    await app.answer('GET', '/api/admin/devices', []);
    app.control('Vincular esta tableta').click();
    await app.settle();
    await answerProgress(app, 7);

    expect(app.path).toBe('/vincular');
  });

  it('a medias, el inicio invita a seguir donde se quedó', async () => {
    const app = await AppHost.open('/', at(3));

    expect(app.text).toContain('Paso 3 de 6: tus fotos');
    expect(app.control('Prepara tu tienda').getAttribute('href')).toBe('/empezar/fotos');
  });

  it('en una tableta vinculada, o si no es el dueño, no estorba', async () => {
    const linked = await AppHost.open('/entrar', at(0, { device: device('admin') }));

    expect(linked.path).toBe('/');
    expect(linked.text).not.toContain('Prepara tu tienda');
  });

  it('el encargado no entra al arranque', async () => {
    const app = await AppHost.open('/empezar', me({ person: manager() }));

    expect(app.path).toBe('/');
  });
});
