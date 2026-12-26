import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { AppHost, NOBODY } from '../testing/app-host';

describe('Restablecer contraseña', () => {
  it('manda el secreto del enlace y lo quita de la dirección', async () => {
    const app = await AppHost.open('/restablecer#secreto', NOBODY);
    expect(TestBed.inject(Location).path(true)).toBe('/restablecer');

    await app.write('Contraseña nueva', 'Elote-asado-88');
    await app.click('Guardar');
    const sent = await app.answer('POST', '/api/auth/reset-password');

    expect(sent).toEqual({ token: 'secreto', newPassword: 'Elote-asado-88' });
    expect(app.path).toBe('/entrar');
  });

  it('un enlace cortado lo dice', async () => {
    const app = await AppHost.open('/restablecer', NOBODY);

    expect(app.text).toContain('A este enlace le falta una parte.');
    expect(app.page.querySelector('form')).toBeNull();
  });
});
