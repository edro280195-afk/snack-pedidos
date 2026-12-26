import { AppHost, device, me, person } from '../testing/app-host';

describe('Vincular esta tableta', () => {
  it('como Cocina, cierra la sesión y pregunta quién eres', async () => {
    const app = await AppHost.open('/vincular', me({ person: person() }));
    await app.click('Cocina');

    const sent = await app.answer('POST', '/api/device/link', { id: 'equipo-kitchen' });
    await app.answer('GET', '/api/auth/me', me({ device: device('kitchen') }));

    expect(sent).toEqual({ role: 'kitchen' });
    expect(app.path).toBe('/quien');
  });

  it('si no se pudo, dice por qué y no sale de aquí', async () => {
    const app = await AppHost.open('/vincular', me({ person: person() }));
    await app.click('Mostrador');
    const message = 'No tienes permiso para hacer esto';
    await app.reject('POST', '/api/device/link', 403, 'not_allowed', message);

    expect(app.text).toContain(message);
    expect(app.path).toBe('/vincular');
  });

  it('como Administración, sigue adentro', async () => {
    const app = await AppHost.open('/vincular', me({ person: person() }));
    await app.click('Administración');
    await app.answer('POST', '/api/device/link', { id: 'equipo-admin' });
    await app.answer('GET', '/api/auth/me', me({ device: device('admin'), person: person() }));

    expect(app.path).toBe('/administrar/cortes');
  });
});
