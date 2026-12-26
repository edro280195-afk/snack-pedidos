import { AppHost, cashier, device, me, person } from '../testing/app-host';

describe('Mi cuenta', () => {
  it('guarda el PIN nuevo', async () => {
    const app = await AppHost.open('/mi-cuenta', me({ person: person({ hasPin: false }) }));
    await app.click('Crear PIN');
    await app.pressPin('4826');
    await app.pressPin('4826');

    const sent = await app.answer('PUT', '/api/auth/my-pin');
    await app.answer('GET', '/api/auth/me', me({ person: person() }));

    expect(sent).toEqual({ pin: '4826' });
    expect(app.text).toContain('Ya tienes uno');
    expect(app.page.querySelector('dialog')).toBeNull();
  });

  it('cambia la contraseña y muestra el error si la actual no es', async () => {
    const app = await AppHost.open('/mi-cuenta', me({ person: person() }));
    app.page.querySelectorAll<HTMLButtonElement>('li button')[1].click();
    await app.settle();
    await app.write('Contraseña actual', 'otra');
    await app.write('Contraseña nueva', 'Elote-asado-88');
    await app.click('Guardar');

    await app.reject(
      'POST',
      '/api/auth/change-password',
      400,
      'wrong_password',
      'Esa no es tu contraseña',
    );

    expect(app.text).toContain('Esa no es tu contraseña');
    expect(app.path).toBe('/mi-cuenta');
  });

  it('quien entró con PIN no puede cambiar sus datos desde ahí', async () => {
    const app = await AppHost.open(
      '/mi-cuenta',
      me({ device: device('counter'), person: cashier() }),
    );

    expect(app.text).toContain('pídeselo al dueño');
    expect(app.text).not.toContain('Cambiar PIN');
  });
});
