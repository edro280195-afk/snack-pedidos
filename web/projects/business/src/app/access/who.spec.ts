import { AppHost, cashier, device, me } from '../testing/app-host';

const PEOPLE = [
  { id: 'persona-ana', name: 'Ana', color: 'elote', hasPin: true },
  { id: 'persona-beto', name: 'Beto', color: 'agua', hasPin: true },
  { id: 'persona-lupita', name: 'Lupita', color: 'durazno', hasPin: false },
];
const COUNTER = me({ device: device('counter') });

describe('¿Quién eres?', () => {
  async function open(): Promise<AppHost> {
    const app = await AppHost.open('/quien', COUNTER);
    await app.answer('GET', '/api/device/people', PEOPLE);
    return app;
  }

  it('muestra a quienes pueden entrar con PIN', async () => {
    const app = await open();

    expect(app.text).toContain('Ana');
    expect(app.text).toContain('Beto');
    expect(app.text).not.toContain('Lupita');
  });

  it('con el PIN correcto entra', async () => {
    const app = await open();
    await app.click('Beto');
    await app.pressPin('7391');

    const sent = await app.answer('POST', '/api/auth/pin');
    await app.answer('GET', '/api/auth/me', me({ device: device('counter'), person: cashier() }));

    expect(sent).toEqual({ staffMemberId: 'persona-beto', pin: '7391' });
    expect(app.path).toBe('/');
    expect(app.text).toContain('Hola, Beto');
  });

  it('con un PIN equivocado avisa y borra los números', async () => {
    const app = await open();
    await app.click('Beto');
    await app.pressPin('9999');

    await app.reject('POST', '/api/auth/pin', 401, 'wrong_pin', 'PIN incorrecto');

    expect(app.text).toContain('PIN incorrecto');
    expect(app.page.querySelectorAll('.filled')).toHaveLength(0);
  });

  it('cambiar de persona borra lo que otra dejó a medias', async () => {
    const app = await open();
    await app.click('Beto');
    await app.pressPin('73');
    await app.click('Ana');

    expect(app.text).toContain('Hola, Ana. Tu PIN');
    expect(app.page.querySelectorAll('.filled')).toHaveLength(0);
  });

  it('si nadie tiene PIN, dice cómo entrar', async () => {
    const app = await AppHost.open('/quien', COUNTER);
    await app.answer('GET', '/api/device/people', []);

    expect(app.text).toContain('Entra con tu usuario.');
    expect(app.control('Entrar con usuario').getAttribute('href')).toBe('/entrar');
  });
});
