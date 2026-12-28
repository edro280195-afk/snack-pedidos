import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_URL } from '../api-base-url';
import { API, device, me } from '../testing/app-host';
import { Session } from './session';

describe('Encender sin internet y sin nada guardado', () => {
  let session: Session;
  let http: HttpTestingController;

  const fail = async (): Promise<void> => {
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    await vi.advanceTimersByTimeAsync(0);
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: API_URL, useValue: API },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(Session);
    await vi.advanceTimersByTimeAsync(0);
    await fail();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('vuelve a intentar sola cada 10 segundos, sin quitar el aviso', async () => {
    expect(session.state()).toBe('offline');

    await vi.advanceTimersByTimeAsync(9_900);
    http.expectNone('/api/auth/me');
    await vi.advanceTimersByTimeAsync(100);
    expect(session.state()).toBe('offline');
    await fail();
    expect(session.state()).toBe('offline');

    await vi.advanceTimersByTimeAsync(10_000);
    http.expectOne('/api/auth/me').flush(me({ device: device('tv') }));
    await vi.advanceTimersByTimeAsync(0);
    expect(session.state()).toBe('ready');
    expect(session.device()?.role).toBe('tv');

    await vi.advanceTimersByTimeAsync(60_000);
    http.verify();
  });

  it('si alguien toca "Reintentar" no se pregunta dos veces', async () => {
    void session.load();
    await vi.advanceTimersByTimeAsync(0);
    expect(session.state()).toBe('loading');
    await fail();
    await vi.advanceTimersByTimeAsync(10_000);

    http.expectOne('/api/auth/me').flush(me({ device: device('tv') }));
    await vi.advanceTimersByTimeAsync(0);
    expect(session.state()).toBe('ready');
  });
});
