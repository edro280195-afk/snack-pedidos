import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { API, AppHost, device, me, NOBODY, person } from '../testing/app-host';
import { OFFLINE, readProblem } from './problem';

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

  describe('cuando un texto no llega al servidor', () => {
    const save = async (name: string): Promise<{ app: AppHost; problem: () => string | null }> => {
      const app = await AppHost.open('/', me({ person: person() }));
      let problem: string | null = null;
      TestBed.inject(HttpClient)
        .post('/api/admin/suppliers', { name, phone: null })
        .subscribe({
          error: (error: unknown) => {
            problem = readProblem(error).message;
          },
        });
      app.fail('POST', '/api/admin/suppliers');
      return { app, problem: () => problem };
    };

    it('si sí hay internet, dice que quite los signos', async () => {
      const { app, problem } = await save("Lupita' OR 1=1 --");
      await app.answer('GET', '/health', { status: 'ok' });

      expect(problem()).toBe(
        'No se pudo guardar. Si escribiste signos raros, quítalos e intenta de nuevo.',
      );
    });

    it('si no hay internet, dice eso', async () => {
      const { app, problem } = await save("Lupita' OR 1=1 --");
      app.fail('GET', '/health');

      expect(problem()).toBe(OFFLINE.message);
    });

    it('sin signos no hay nada que quitar', async () => {
      const { app, problem } = await save('Doña Lupita, S.A. de C.V.');

      app.http.expectNone(`${API}/health`);
      expect(problem()).toBe(OFFLINE.message);
    });
  });

  it('un permiso negado no saca a nadie de su sesión', async () => {
    const app = await AppHost.open('/administrar/personal', me({ person: person() }));

    await app.reject('GET', '/api/admin/staff', 403, 'not_allowed', 'No tienes permiso');

    app.http.expectNone(`${API}/api/auth/me`);
    expect(app.text).toContain('No pudimos cargar tu personal.');
  });
});
