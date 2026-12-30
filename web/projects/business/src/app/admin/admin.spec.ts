import { StaffListItem } from '../api/types';
import { AppHost, device, me, person } from '../testing/app-host';
import { fakeCamera, photoFile } from '../testing/fake-camera';

const ANA: StaffListItem = {
  id: 'persona-ana',
  name: 'Ana',
  color: 'elote',
  role: 'owner',
  active: true,
  username: 'ana.elotesluna',
  hasPin: true,
  hasTemporaryPassword: false,
  canRunSalesDay: false,
  isMe: true,
};
const BETO: StaffListItem = {
  ...ANA,
  id: 'persona-beto',
  name: 'Beto',
  role: 'cashier',
  username: null,
  isMe: false,
};
const OWNER = me({ device: device('admin'), person: person() });

describe('Personal', () => {
  async function open(): Promise<AppHost> {
    const app = await AppHost.open('/administrar/personal', OWNER);
    await app.answer('GET', '/api/admin/staff', [ANA, BETO]);
    return app;
  }

  it('la acción de cada pestaña va en el encabezado, fuera de la lista', async () => {
    const app = await open();
    const header = () => app.page.querySelector('app-page-header')?.textContent ?? '';
    expect(header()).toContain('Agregar persona');

    await app.click('Turnos');
    expect(header()).not.toContain('Agregar persona');
  });

  it('agrega a alguien con PIN y actualiza la lista', async () => {
    const app = await open();
    await app.click('Agregar persona');
    await app.write('Nombre', 'Caro');
    await app.write('PIN de 4 números', '7391');
    app.page.querySelector<HTMLFormElement>('dialog form')?.requestSubmit();
    await app.settle();

    const sent = await app.answer('POST', '/api/admin/staff', {
      id: 'caro',
      temporaryPassword: null,
    });
    await app.answer('GET', '/api/auth/me', OWNER);
    await app.answer('GET', '/api/admin/staff', [ANA, BETO, { ...BETO, id: 'caro', name: 'Caro' }]);

    expect(sent).toEqual({
      name: 'Caro',
      role: 'cashier',
      username: null,
      pin: '7391',
      canRunSalesDay: false,
    });
    expect(app.page.querySelector('dialog')).toBeNull();
    expect(app.text).toContain('Caro');
  });

  it('con usuario, lo sugiere y muestra la contraseña temporal una sola vez', async () => {
    const app = await open();
    await app.click('Agregar persona');
    await app.write('Nombre', 'Lupita Peña');
    const radios = app.page.querySelectorAll<HTMLInputElement>('input[name=entry]');
    radios[1].click();
    await app.settle();
    app.page.querySelector<HTMLFormElement>('dialog form')?.requestSubmit();
    await app.settle();

    const sent = await app.answer('POST', '/api/admin/staff', {
      id: 'lupita',
      temporaryPassword: 'abcde-fghij',
    });
    await app.answer('GET', '/api/auth/me', OWNER);
    await app.answer('GET', '/api/admin/staff', [ANA, BETO]);

    expect(sent).toMatchObject({ username: 'lupita.elotesluna', pin: null });
    expect(app.text).toContain('abcde-fghij');
    await app.click('Ya la tengo');
    expect(app.text).not.toContain('abcde-fghij');
  });

  it('a alguien se le quita el acceso sin borrarlo', async () => {
    const app = await open();
    await app.click('Beto');
    app.page.querySelector<HTMLInputElement>('input[name=active]')?.click();
    await app.settle();
    await app.click('Guardar');

    const sent = await app.answer('PUT', '/api/admin/staff/persona-beto');

    expect(sent).toEqual({ name: 'Beto', role: 'cashier', active: false, canRunSalesDay: false });
  });

  it('abrir caja y hacer el corte se le da a quien trabaja en caja, por su nombre', async () => {
    const app = await open();
    await app.click('Beto');
    app.page.querySelector<HTMLInputElement>('input[name=canRunSalesDay]')?.click();
    await app.settle();
    await app.click('Guardar');

    expect(await app.answer('PUT', '/api/admin/staff/persona-beto')).toMatchObject({
      role: 'cashier',
      canRunSalesDay: true,
    });
  });

  it('a cocina no se le ofrece', async () => {
    const app = await open();
    await app.click('Beto');
    app.page.querySelector<HTMLInputElement>('input[value=kitchen]')?.click();
    await app.settle();

    expect(app.page.querySelector('input[name=canRunSalesDay]')).toBeNull();
  });

  describe('Quién cambió sus permisos', () => {
    it('dice qué cambió, quién lo hizo y cuándo', async () => {
      const app = await open();
      await app.click('Beto');
      await app.click('Quién cambió sus permisos');
      const change = { oldRole: null, newRole: null, by: 'Ana', at: '2026-12-29T23:40:00Z' };
      await app.answer('GET', '/api/admin/staff/persona-beto/changes', [
        { ...change, id: '5', kind: 'access_off' },
        { ...change, id: '4', kind: 'role', oldRole: 'cashier', newRole: 'manager', by: 'Caro' },
        { ...change, id: '3', kind: 'sales_day_off' },
        { ...change, id: '2', kind: 'sales_day_on' },
        { ...change, id: '1', kind: 'added', newRole: 'cashier' },
      ]);

      const read = (part: string): string[] =>
        [...app.page.querySelectorAll(`app-staff-changes li ${part}`)].map((line) =>
          line.textContent.trim(),
        );
      expect(read('strong')).toEqual([
        'Ya no puede entrar a la app',
        'De Caja a Encargado',
        'Ya no puede abrir caja ni hacer el corte',
        'Ya puede abrir caja y hacer el corte',
        'Se agregó como Caja',
      ]);
      expect(read('small').map((line) => line.split(' · ')[0])).toEqual([
        'Ana',
        'Caro',
        'Ana',
        'Ana',
        'Ana',
      ]);
      expect(read('small')[0]).toContain('5:40');

      await app.click('Volver');
      expect(app.text).toContain('Puede entrar a la app');
    });

    it('si nadie ha cambiado nada, lo dice', async () => {
      const app = await open();
      await app.click('Ana (tú)');
      await app.click('Quién cambió sus permisos');
      await app.answer('GET', '/api/admin/staff/persona-ana/changes', []);

      expect(app.text).toContain('Nadie ha cambiado sus permisos.');
    });
  });

  it('nadie se quita su propio acceso ni cambia su puesto', async () => {
    const app = await open();
    await app.click('Ana (tú)');

    expect(app.page.querySelector('input[name=active]')).toBeNull();
    expect(app.page.querySelector('input[name=role]')).toBeNull();
  });
});

describe('Pantallas', () => {
  const COUNTER = {
    id: 'mostrador',
    name: 'Mostrador',
    role: 'counter',
    lastSeenAt: null,
    isThisDevice: false,
  };

  async function open(isThisDevice = false): Promise<AppHost> {
    const app = await AppHost.open('/administrar/pantallas', OWNER);
    await app.answer('GET', '/api/admin/devices', [{ ...COUNTER, isThisDevice }]);
    return app;
  }

  it('vincula una tele con su código', async () => {
    const app = await open();
    await app.click('Agregar tele');
    await app.write('Código de la tele', '358 651');
    await app.click('Vincular');

    const sent = await app.answer('POST', '/api/admin/devices/approve');
    await app.answer('GET', '/api/admin/devices', [COUNTER]);

    expect(sent).toEqual({ code: '358 651' });
    expect(app.page.querySelector('dialog')).toBeNull();
  });

  it('pide confirmar antes de desvincular', async () => {
    const app = await open();
    await app.click('Mostrador');
    await app.click('Desvincular');
    expect(app.text).toContain('dejará de funcionar');

    await app.click('Sí, desvincular');
    await app.answer('DELETE', '/api/admin/devices/mostrador');
    await app.answer('GET', '/api/admin/devices', []);

    expect(app.text).toContain('Aún no hay pantallas.');
  });

  it('al desvincular esta misma pantalla, sale', async () => {
    const app = await open(true);
    await app.click('Mostrador');
    await app.click('Desvincular');
    await app.click('Sí, desvincular');
    await app.answer('DELETE', '/api/admin/devices/mostrador');
    await app.answer('GET', '/api/auth/me', { business: null, device: null, person: null });

    expect(app.path).toBe('/entrar');
  });
});

const PHOTOS = 'https://fotos.ejemplo.test/b/luna';
const UPLOAD_URL = 'https://subidas.ejemplo.test/logo';

describe('Ajustes', () => {
  it('guarda solo cuando hay cambios', async () => {
    const settings = {
      name: 'Elotes Luna',
      pinEnabled: true,
      cashierCanRefund: false,
      cashierSeesDifference: true,
      allowCustomerAddons: true,
      showNamesOnTv: true,
      logoId: null,
    };
    const app = await AppHost.open('/administrar/ajustes', OWNER);
    await app.answer('GET', '/api/admin/settings', { settings, photosUrl: PHOTOS });
    expect(app.control('Guardar').hasAttribute('disabled')).toBe(true);

    app.page.querySelector<HTMLInputElement>('input[name=showNamesOnTv]')?.click();
    await app.settle();
    await app.click('Guardar');
    const sent = await app.answer('PUT', '/api/admin/settings');
    await app.answer('GET', '/api/auth/me', OWNER);

    expect(sent).toEqual({ ...settings, showNamesOnTv: false });
    expect(app.control('Guardar').hasAttribute('disabled')).toBe(true);
  });

  it('el logo se sube al elegirlo y queda puesto al guardar', async () => {
    fakeCamera();
    const settings = {
      name: 'Elotes Luna',
      pinEnabled: true,
      cashierCanRefund: false,
      cashierSeesDifference: true,
      allowCustomerAddons: true,
      showNamesOnTv: true,
      logoId: null,
    };
    const app = await AppHost.open('/administrar/ajustes', OWNER);
    await app.answer('GET', '/api/admin/settings', { settings, photosUrl: PHOTOS });
    expect(app.text).toContain('Sin logo');

    const field = app.page.querySelector<HTMLInputElement>('input[type=file]:not([capture])');
    Object.defineProperty(field, 'files', { value: [photoFile('logo.png', 'image/png')] });
    field?.dispatchEvent(new Event('change'));
    await app.settle();
    await app.answer('POST', '/api/admin/photos', { id: 'logo-nuevo', uploadUrl: UPLOAD_URL });
    expect(app.text).toContain('Subiendo el logo…');
    expect(app.control('Guardar').hasAttribute('disabled')).toBe(true);
    app.http.expectOne({ method: 'PUT', url: UPLOAD_URL }).flush('');
    await app.settle();
    await app.answer('POST', '/api/admin/photos/logo-nuevo/complete', {
      id: 'logo-nuevo',
      color: '#fff',
    });

    expect(app.page.querySelector<HTMLImageElement>('img[alt="Tu logo"]')?.src).toBe(
      `${PHOTOS}/logo-nuevo-320.webp`,
    );
    await app.click('Guardar');
    expect(await app.answer('PUT', '/api/admin/settings')).toEqual({
      ...settings,
      logoId: 'logo-nuevo',
    });
  });
});

describe('La barra de Administración en un celular', () => {
  const extras = (app: AppHost): readonly string[] =>
    Array.from(app.page.querySelectorAll('nav .extra'), (link) => link.textContent.trim());

  it('guarda en "Más" lo que no cabe', async () => {
    const app = await AppHost.open('/administrar/ajustes', me({ person: person() }));
    expect(extras(app)).toEqual(['Cortes', 'Personal', 'Horario', 'Pantallas', 'Ajustes']);
    expect(app.page.querySelector('.more')?.getAttribute('aria-current')).toBe('true');

    await app.click('Más');
    await app.click('Pantallas');

    expect(app.path).toBe('/administrar/pantallas');
    expect(app.page.querySelector('dialog')).toBeNull();
  });

  it('con pocas secciones no hace falta', async () => {
    const reader = person({ permissions: ['see_reports'] });
    const app = await AppHost.open('/administrar/hoy', me({ person: reader }));

    expect(extras(app)).toEqual([]);
    expect(app.page.querySelector('.more')).toBeNull();
  });
});
