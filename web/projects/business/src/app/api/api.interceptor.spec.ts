import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { API, AppHost, device, me, NOBODY, person } from '../testing/app-host';

describe('Llamadas a la API', () => {
  it('manda las cookies solo a nuestro servidor', async () => {
    const app = await AppHost.open('/', me({ person: person() }));
    const http = TestBed.inject(HttpClient);

    http.get('/api/admin/staff').subscribe();
    http.get('https://otro.ejemplo.test/archivo').subscribe();

    expect(app.http.expectOne(`${API}/api/admin/staff`).request.withCredentials).toBe(true);
    expect(app.http.expectOne('https://otro.ejemplo.test/archivo').request.withCredentials).toBe(
      false,
    );
  });

  it('un texto que parece ataque viaja con sus signos escapados', async () => {
    const app = await AppHost.open('/', me({ person: person() }));
    const http = TestBed.inject(HttpClient);
    const name = "Robert'); DROP TABLE customer_order;--";

    http.post('/api/admin/uno', { name }).subscribe();
    http.post('/api/admin/dos', { name: 'Lupita' }).subscribe();

    const { request } = app.http.expectOne(`${API}/api/admin/uno`);
    expect(request.headers.get('Content-Type')).toBe('application/json');
    expect(request.body).not.toContain("'");
    expect(JSON.parse(request.body as string)).toEqual({ name });
    expect(app.http.expectOne(`${API}/api/admin/dos`).request.body).toEqual({ name: 'Lupita' });
  });

  it('si la sesión se cerró por fuera, lleva a donde toca', async () => {
    const app = await AppHost.open('/administrar/personal', me({ person: person() }));

    await app.reject('GET', '/api/admin/staff', 401, 'sign_in_required', 'Entra de nuevo');
    await app.answer('GET', '/api/auth/me', NOBODY);

    expect(app.path).toBe('/entrar');
  });

  it('si desactivan a la persona en una tableta, vuelve a preguntar quién eres', async () => {
    const app = await AppHost.open(
      '/administrar/personal',
      me({ device: device('admin'), person: person() }),
    );

    await app.reject('GET', '/api/admin/staff', 401, 'sign_in_required', 'Entra de nuevo');
    await app.answer('GET', '/api/auth/me', me({ device: device('admin') }));

    expect(app.path).toBe('/quien');
  });

  it('un permiso negado no saca a nadie de su sesión', async () => {
    const app = await AppHost.open('/administrar/personal', me({ person: person() }));

    await app.reject('GET', '/api/admin/staff', 403, 'not_allowed', 'No tienes permiso');

    app.http.expectNone(`${API}/api/auth/me`);
    expect(app.text).toContain('No pudimos cargar tu personal.');
  });
});
