import { AppHost, device, me, NOBODY, person } from '../testing/app-host';

describe('Entrar', () => {
  async function submit(app: AppHost): Promise<void> {
    await app.write('Usuario', 'ana.elotesluna');
    await app.write('Contraseña', 'Mazorca-27');
    await app.click('Entrar');
  }

  it('con un solo negocio entra directo', async () => {
    const app = await AppHost.open('/entrar', NOBODY);
    await submit(app);

    const sent = await app.answer('POST', '/api/auth/login', { businesses: [] });
    await app.answer('GET', '/api/auth/me', me({ person: person() }));

    expect(sent).toEqual({ username: 'ana.elotesluna', password: 'Mazorca-27', remember: true });
    expect(app.path).toBe('/');
    expect(app.text).toContain('Hola, Ana');
  });

  it('con varios negocios pregunta a cuál entra', async () => {
    const app = await AppHost.open('/entrar', NOBODY);
    await submit(app);
    await app.answer('POST', '/api/auth/login', {
      businesses: [
        { id: 'uno', name: 'Elotes Luna' },
        { id: 'dos', name: 'Snacks Sol' },
      ],
    });
    expect(app.text).toContain('¿A cuál entras?');

    await app.click('Snacks Sol');
    const sent = await app.answer('POST', '/api/auth/select-business');
    await app.answer('GET', '/api/auth/me', me({ person: person() }));

    expect(sent).toEqual({ businessId: 'dos' });
    expect(app.path).toBe('/');
  });

  it('si falla, muestra el error y deja intentar otra vez', async () => {
    const app = await AppHost.open('/entrar', NOBODY);
    await submit(app);

    await app.reject(
      'POST',
      '/api/auth/login',
      401,
      'wrong_password',
      'Usuario o contraseña incorrectos.',
    );

    expect(app.page.querySelector('[role=alert]')?.textContent).toContain('incorrectos');
    expect(app.control('Entrar').hasAttribute('disabled')).toBe(false);
  });

  it('un doble toque manda una sola vez', async () => {
    const app = await AppHost.open('/entrar', NOBODY);
    await submit(app);
    app.page.querySelector('form')?.dispatchEvent(new Event('submit'));
    await app.settle();

    await app.answer('POST', '/api/auth/login', { businesses: [] });
  });

  it('quien venía a administrar llega a donde iba', async () => {
    const app = await AppHost.open(
      '/administrar/pantallas',
      me({ device: device('counter'), person: person({ signedInWith: 'pin' }) }),
    );
    expect(app.text).toContain('Para administrar no basta el PIN.');
    await submit(app);
    await app.answer('POST', '/api/auth/login', { businesses: [] });
    await app.answer('GET', '/api/auth/me', me({ device: device('counter'), person: person() }));

    expect(app.path).toBe('/administrar/pantallas');
  });

  it('la contraseña temporal no se pide dos veces', async () => {
    const app = await AppHost.open('/entrar', NOBODY);
    await submit(app);
    await app.answer('POST', '/api/auth/login', { businesses: [] });
    await app.answer('GET', '/api/auth/me', me({ person: person({ mustChangePassword: true }) }));
    expect(app.path).toBe('/cambiar-contrasena');
    expect(app.text).not.toContain('Contraseña temporal');

    await app.write('Contraseña nueva', 'Elote-asado-88');
    await app.click('Guardar');
    const sent = await app.answer('POST', '/api/auth/change-password');
    await app.answer('GET', '/api/auth/me', me({ person: person() }));

    expect(sent).toEqual({ currentPassword: 'Mazorca-27', newPassword: 'Elote-asado-88' });
    expect(app.path).toBe('/');
  });

  it('si recargó la página, sí pide la temporal', async () => {
    const app = await AppHost.open('/', me({ person: person({ mustChangePassword: true }) }));

    expect(app.text).toContain('Contraseña temporal');
  });
});
