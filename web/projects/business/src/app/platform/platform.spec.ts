import { addMonths } from '../schedules/dates';
import { AppHost, me, NOBODY, person } from '../testing/app-host';
import { describeEntry, suggestSlug } from './platform-texts';
import {
  BusinessDetail,
  BusinessSummary,
  PlatformActionKind,
  PlatformBusinesses,
} from './platform-types';

const ADMIN = { username: 'soporte', mustChangePassword: false };
const LUNA: BusinessSummary = {
  id: 'luna',
  name: 'Elotes Luna',
  slug: 'elotes-luna',
  timezone: 'America/Matamoros',
  plan: 'active',
  lastDay: '2099-01-31',
  pausesOn: '2099-02-06',
  createdAt: '2026-12-01T18:00:00Z',
  lastSeenAt: null,
};
const SOL: BusinessSummary = {
  ...LUNA,
  id: 'sol',
  name: 'Antojitos Sol',
  slug: 'antojitos-sol',
  plan: 'past_due',
  lastDay: '2026-12-20',
  pausesOn: '2026-12-26',
};
const LIST: PlatformBusinesses = { monthlyPrice: 299, businesses: [LUNA, SOL] };
const DETAIL: BusinessDetail = {
  summary: LUNA,
  isPractice: false,
  paidUntil: '2099-01-31',
  owners: [{ name: 'Ana', username: 'ana.elotesluna' }],
  people: 3,
  devices: 2,
  history: [
    {
      id: 'pago',
      kind: 'paid',
      actor: 'soporte',
      detail: null,
      amount: 299,
      coveredUntil: '2099-01-31',
      createdAt: '2026-12-20T18:00:00Z',
    },
  ],
};

const BUSINESSES = '/api/platform/businesses';

/** Con la sesión del panel ya abierta. */
async function enter(path: '/plataforma' | '/plataforma/luna'): Promise<AppHost> {
  const app = await AppHost.open('/plataforma/entrar', NOBODY);
  app.go('/plataforma');
  await app.answerGuard('/api/platform/me', ADMIN);
  await app.answer('GET', BUSINESSES, LIST);
  if (path !== '/plataforma') {
    await app.click('Elotes Luna');
    await app.answer('GET', `${BUSINESSES}/luna`, DETAIL);
  }

  expect(app.path).toBe(path);
  return app;
}

/** Después de un cambio se vuelve a leer el negocio y la lista. */
async function answerReload(app: AppHost, detail: BusinessDetail): Promise<void> {
  await app.answer('GET', `${BUSINESSES}/luna`, detail);
  await app.answer('GET', BUSINESSES, LIST);
}

describe('Panel de plataforma', () => {
  // Los nombres son los que manda el servidor: PanelTests los comprueba del otro lado.
  it.each<[PlatformActionKind, string | null, string]>([
    ['created', null, 'Se dio de alta'],
    ['paid', null, 'Pago de $299 hasta el 31 ene 2099'],
    ['suspended', 'No ha pagado', 'En pausa: No ha pagado'],
    ['resumed', null, 'Se reactivó'],
    ['owner_reset', 'ana.elotesluna', 'Enlace de acceso para ana.elotesluna'],
  ])('el historial explica %s', (kind, detail, text) => {
    expect(describeEntry({ ...DETAIL.history[0], kind, detail })).toBe(text);
  });

  it('primero sale a quien hay que cobrarle', async () => {
    const app = await enter('/plataforma');
    const names = Array.from(app.page.querySelectorAll('.row strong'), (one) => one.textContent);

    expect(names).toEqual(['Antojitos Sol', 'Elotes Luna']);
    expect(app.text).toContain('Venció el 20 dic 2026. Se pausa el 26 dic');
    expect(app.text).toContain('Pagado hasta el 31 ene 2099');
  });

  it('ser dueño de una tienda no abre el panel', async () => {
    const app = await AppHost.open('/', me({ person: person() }));
    app.go('/plataforma');
    const refused = { code: 'platform_sign_in_required', title: 'Entra al panel.' };
    await app.answerGuard('/api/platform/me', refused, 401);

    expect(app.path).toBe('/plataforma/entrar');
    app.http.expectNone((call) => call.url.endsWith('/api/auth/me'));
  });

  it('la contraseña temporal solo sirve para crear la definitiva', async () => {
    const app = await AppHost.open('/plataforma/entrar', NOBODY);
    await app.write('Usuario', 'soporte');
    await app.write('Contraseña', 'temporal');
    app.page.querySelector('form')?.requestSubmit();
    await app.settle();
    const temporary = { ...ADMIN, mustChangePassword: true };
    const login = app.http.expectOne((call) => call.url.endsWith('/api/platform/login'));
    expect(login.request.body).toEqual({ username: 'soporte', password: 'temporal' });
    login.flush(temporary);
    await app.answerGuard('/api/platform/me', temporary);
    await app.answerGuard('/api/platform/me', temporary);

    expect(app.path).toBe('/plataforma/contrasena');
    expect(app.text).toContain('La que tienes es temporal');
  });

  it('da de alta un negocio y enseña una sola vez la contraseña de su dueño', async () => {
    const app = await enter('/plataforma');
    await app.click('Agregar negocio');
    await app.write('Nombre del negocio', 'Elotes Doña Mari');
    await app.write('Nombre del dueño', 'María Pérez');
    app.page.querySelector('form')?.requestSubmit();
    await app.settle();

    const sent = await app.answer('POST', BUSINESSES, {
      id: 'luna',
      ownerUsername: 'maria.elotesdonamari',
      temporaryPassword: 'Taco-4821-Sol',
    });
    expect(sent).toEqual({
      name: 'Elotes Doña Mari',
      slug: 'elotes-dona-mari',
      timezone: 'America/Mexico_City',
      ownerName: 'María Pérez',
      ownerUsername: 'maria.elotesdonamari',
      useTemplate: false,
    });
    expect(app.text).toContain('Taco-4821-Sol');

    // Este navegador no deja copiar: lo dice junto a la contraseña, no en silencio.
    await app.click('Copiar');
    expect(app.page.querySelector('dialog [role=alert]')?.textContent).toContain('No se copió');
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.resolve() } });
    await app.click('Copiar');
    vi.unstubAllGlobals();
    expect(app.text).toContain('Copiada');
    expect(app.text).not.toContain('No se copió');

    await app.click('Ya la tengo');
    await answerReload(app, DETAIL);
    expect(app.path).toBe('/plataforma/luna');
    expect(app.text).not.toContain('Taco-4821-Sol');
  });

  it('un pago se suma a lo que ya tenía cubierto', async () => {
    const app = await enter('/plataforma/luna');
    await app.click('Registrar pago');
    app.page.querySelectorAll<HTMLInputElement>('.option input')[1].click();
    await app.settle();
    app.page.querySelector('form')?.requestSubmit();
    await app.settle();

    expect(await app.answer('POST', `${BUSINESSES}/luna/payments`)).toEqual({
      until: '2099-04-30',
      amount: 897,
    });
    await answerReload(app, DETAIL);
    expect(app.page.querySelector('dialog')).toBeNull();
  });

  it('pausar pide un motivo, y se puede quitar', async () => {
    const app = await enter('/plataforma/luna');
    await app.click('Poner en pausa');
    expect(app.control('Poner en pausa').hasAttribute('disabled')).toBe(true);
    await app.click('No ha pagado');
    await app.click('Poner en pausa');
    expect(await app.answer('POST', `${BUSINESSES}/luna/suspend`)).toEqual({
      reason: 'No ha pagado',
    });
    await answerReload(app, { ...DETAIL, summary: { ...LUNA, plan: 'suspended' } });
    expect(app.text).toContain('No puede abrir caja');

    await app.click('Quitar pausa');
    const reason = 'Su plan ya venció. Registra un pago para reactivarlo.';
    await app.reject('POST', `${BUSINESSES}/luna/resume`, 400, 'invalid', reason);
    expect(app.text).toContain(reason);
  });

  it('el enlace del dueño lleva el secreto donde no viaja a ningún servidor', async () => {
    const app = await enter('/plataforma/luna');
    await app.click('Darle acceso');
    await app.click('Crear enlace');
    expect(
      await app.answer('POST', `${BUSINESSES}/luna/owner-reset`, { token: 'secreto' }),
    ).toEqual({ username: 'ana.elotesluna' });

    expect(app.text).toContain(`${location.origin}/restablecer#secreto`);
  });

  it('si la sesión venció, vuelve a pedir la entrada sin tocar la de la tienda', async () => {
    const app = await enter('/plataforma/luna');
    await app.click('Negocios');
    await app.click('Antojitos Sol');
    await app.reject('GET', `${BUSINESSES}/sol`, 401, 'platform_sign_in_required', 'Entra');

    expect(app.path).toBe('/plataforma/entrar');
    app.http.expectNone((call) => call.url.endsWith('/api/auth/me'));
  });
});

describe('Lo que propone el panel', () => {
  it.each([
    ['Elotes Doña Mari', 'elotes-dona-mari'],
    ['  ¡Papas & Más! ', 'papas-mas'],
    ['Ñ', 'n'],
    ['', ''],
  ])('el nombre corto de "%s"', (name, slug) => {
    expect(suggestSlug(name)).toBe(slug);
  });

  it.each([
    ['2027-01-31', 1, '2027-02-28'],
    ['2027-12-15', 1, '2028-01-15'],
    ['2028-02-29', 12, '2029-02-28'],
    ['2026-12-27', 3, '2027-03-27'],
  ])('%s más %i meses', (date, months, expected) => {
    expect(addMonths(date, months)).toBe(expected);
  });
});
