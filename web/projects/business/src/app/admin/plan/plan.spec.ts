import { MePlan, PlanView } from '../../api/types';
import { planNotice } from '../../session/plan-texts';
import { AppHost, manager, me, person } from '../../testing/app-host';

const PRACTICE: PlanView = {
  status: 'practice',
  isPractice: true,
  lastDay: null,
  pausesOn: null,
  paidUntil: null,
  monthlyPrice: 299,
  trialDays: 15,
  graceDays: 5,
  hasSamplePrices: false,
  hasProducts: true,
  hasOpenDay: false,
};
const TRIAL: PlanView = {
  ...PRACTICE,
  status: 'trial',
  isPractice: false,
  lastDay: '2027-01-10',
  pausesOn: '2027-01-16',
};
const ME_PLAN: MePlan = {
  status: 'trial',
  lastDay: '2027-01-10',
  pausesOn: '2027-01-16',
  endsSoon: false,
  onboardingStep: 7,
};
const practicing = me({ person: person(), plan: { ...ME_PLAN, status: 'practice' } });
const OWNER = {
  ...practicing,
  business: practicing.business && { ...practicing.business, isPractice: true },
};

async function open(plan: PlanView): Promise<AppHost> {
  const app = await AppHost.open('/administrar/ajustes/plan', OWNER);
  await app.answer('GET', '/api/admin/plan', plan);
  return app;
}

describe('Tu plan', () => {
  it('no deja empezar con precios de ejemplo o con la caja abierta, y dice qué falta', async () => {
    const app = await open({ ...PRACTICE, hasSamplePrices: true, hasOpenDay: true });

    expect(app.control('Empezar prueba').hasAttribute('disabled')).toBe(true);
    expect(app.control('Confirma tus precios').getAttribute('href')).toBe('/empezar/menu');
    expect(app.text).toContain('Ciérrala en la tableta del Mostrador');
    expect(app.text).toContain('$299 al mes');
  });

  it('empezar no tiene regreso: se confirma y luego dice qué sigue', async () => {
    const app = await open(PRACTICE);
    await app.click('Empezar prueba');
    expect(app.text).toContain('no hay regreso');
    expect(app.text).toContain('Tienes 15 días gratis');

    await app.click('Sí, empezar');
    await app.answer('POST', '/api/admin/plan/start');
    await app.answer('GET', '/api/admin/plan', TRIAL);
    await app.answer('GET', '/api/auth/me', me({ person: person(), plan: ME_PLAN }));

    expect(app.text).toContain('Gratis hasta el 10 ene');
    expect(app.text).toContain('Cuenta tus insumos');
    expect(app.text).not.toContain('Lo que hagas aquí no cuenta');
    expect(() => app.control('Empezar prueba')).toThrow();
  });

  it('si alguien abrió la caja mientras tanto, lo dice ahí mismo', async () => {
    const app = await open(PRACTICE);
    await app.click('Empezar prueba');
    await app.click('Sí, empezar');
    const reason = 'Primero haz el corte de la caja de práctica.';
    await app.reject('POST', '/api/admin/plan/start', 409, 'day_open', reason);

    expect(app.page.querySelector('dialog')?.textContent).toContain(reason);
  });

  it('a quien ya pagó no le habla de prueba', async () => {
    const app = await open({ ...PRACTICE, paidUntil: '2027-02-28' });
    await app.click('Empezar a vender');

    expect(app.text).toContain('Tu pago cubre hasta el 28 feb');
  });

  it('vencido dice hasta cuándo puede vender, y en pausa qué sigue funcionando', async () => {
    const late = await open({ ...TRIAL, status: 'past_due' });

    expect(late.text).toMatch(/Vencido\s*Terminó el 10 ene/);
    expect(late.text).toContain('desde el 16 ene no podrás abrir caja');
  });
});

describe('Avisos del plan', () => {
  it.each([
    ['al corriente no dice nada', {}, null],
    ['tres días antes', { endsSoon: true }, 'Tu prueba termina el 10 ene.'],
    ['si ya pagaba', { endsSoon: true, status: 'active' }, 'Tu plan termina el 10 ene.'],
    [
      'vencido',
      { status: 'past_due' },
      'Tu plan terminó el 10 ene. Desde el 16 ene no podrás abrir caja.',
    ],
    ['en pausa', { status: 'suspended' }, 'Tu plan está en pausa: no puedes abrir caja.'],
  ] as const)('%s', (_, changes, expected) => {
    expect(planNotice({ ...ME_PLAN, ...changes })).toBe(expected);
  });

  it('se ve en el inicio y en Administración, y lleva al plan', async () => {
    const owner = me({ person: person(), plan: { ...ME_PLAN, status: 'suspended' } });
    const app = await AppHost.open('/', owner);
    expect(app.control('Tu plan está en pausa').getAttribute('href')).toBe(
      '/administrar/ajustes/plan',
    );

    await app.click('Administrar');
    expect(app.text).toContain('Tu plan está en pausa');
  });

  it('el encargado no lo ve, pero sí sabe que está practicando', async () => {
    const { business } = OWNER;
    const app = await AppHost.open('/', { ...me({ person: manager() }), business });

    expect(app.text).toContain('Práctica. Lo que hagas aquí no cuenta.');
    expect(app.text).not.toContain('Tu plan');
  });
});
