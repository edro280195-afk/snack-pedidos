import { AppHost, cashier, device, me, person } from '../testing/app-host';

describe('Inicio', () => {
  const width = window.innerWidth;

  afterEach(() => {
    window.innerWidth = width;
  });

  it('guía al dueño por lo que falta, un paso a la vez', async () => {
    const app = await AppHost.open('/', me({ person: person({ hasPin: false }) }));

    expect(app.page.querySelector('.next')?.textContent).toContain('Crea tu PIN');
    expect(app.text).toContain('Vincula esta tableta');
  });

  it('en su celular no le propone vincularlo', async () => {
    window.innerWidth = 375;
    const app = await AppHost.open('/', me({ person: person({ hasPin: false }) }));

    expect(app.text).toContain('Crea tu PIN');
    expect(app.text).not.toContain('Vincula esta tableta');
  });

  it('con todo listo, administrar es lo principal', async () => {
    const app = await AppHost.open('/', me({ device: device('admin'), person: person() }));

    expect(app.text).not.toContain('Para empezar');
    expect(app.control('Administrar').classList).toContain('button-primary');
  });

  it('caja no ve administrar y puede cambiar de persona', async () => {
    const app = await AppHost.open('/', me({ device: device('counter'), person: cashier() }));
    expect(app.text).not.toContain('Administrar');
    expect(app.control('Mostrador').classList).toContain('button-primary');

    await app.click('Cambiar persona');
    await app.answer('POST', '/api/auth/logout');
    await app.answer('GET', '/api/auth/me', me({ device: device('counter') }));

    expect(app.path).toBe('/quien');
  });
});
