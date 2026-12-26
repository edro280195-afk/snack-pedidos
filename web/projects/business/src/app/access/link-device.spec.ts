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

  it('como Administración, sigue adentro', async () => {
    const app = await AppHost.open('/vincular', me({ person: person() }));
    await app.click('Administración');
    await app.answer('POST', '/api/device/link', { id: 'equipo-admin' });
    await app.answer('GET', '/api/auth/me', me({ device: device('admin'), person: person() }));

    expect(app.path).toBe('/administrar/personal');
  });
});
