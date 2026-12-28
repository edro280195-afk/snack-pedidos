import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { apiInterceptor } from '../api/api.interceptor';
import { API_URL } from '../api-base-url';
import { API, device, me, NOBODY } from '../testing/app-host';
import { Session } from '../session/session';
import { Television } from './television';
import { TvPairing } from './tv-pairing';

const FIRST = {
  id: 'uno',
  code: '358651',
  secret: 'secreto-uno',
  expiresAt: '2027-01-01T00:10:00Z',
};
const SECOND = {
  id: 'dos',
  code: '904412',
  secret: 'secreto-dos',
  expiresAt: '2027-01-01T00:20:00Z',
};

describe('Vincular una tele', () => {
  let fixture: ComponentFixture<TvPairing>;
  let http: HttpTestingController;

  const text = (): string => (fixture.nativeElement as HTMLElement).textContent;
  const wait = async (milliseconds: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(milliseconds);
    fixture.detectChanges();
  };

  const open = async (television: Partial<Television> | null = null): Promise<void> => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: API_URL, useValue: API },
        ...(television === null ? [] : [{ provide: Television, useValue: television }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TvPairing);
    http.expectOne(`${API}/api/auth/me`).flush(NOBODY);
    http.expectOne(`${API}/api/device/pairing`).flush(FIRST);
    await wait(0);
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  it('muestra el código en dos partes', async () => {
    await open();
    expect(text()).toContain('358 651');
  });

  it('pregunta con su secreto y, al aprobarla, deja de preguntar', async () => {
    await open();
    await wait(3000);
    const claim = http.expectOne(`${API}/api/device/pairing/uno/claim`);
    expect(claim.request.body).toEqual({ secret: 'secreto-uno' });
    claim.flush({ linked: false });
    await wait(3000);
    http.expectOne(`${API}/api/device/pairing/uno/claim`).flush({ linked: true });
    await wait(0);
    http.expectOne(`${API}/api/auth/me`).flush(me({ device: device('tv') }));
    await wait(0);

    expect(TestBed.inject(Session).device()?.role).toBe('tv');
    await wait(10_000);
    http.verify();
  });

  it('cuando el código vence, pide otro', async () => {
    await open();
    await wait(3000);
    http
      .expectOne(`${API}/api/device/pairing/uno/claim`)
      .flush({ code: 'not_found', title: 'Venció' }, { status: 404, statusText: 'Not Found' });
    await wait(3000);
    http.expectOne(`${API}/api/device/pairing`).flush(SECOND);
    await wait(0);

    expect(text()).toContain('904 412');
  });

  it('sin internet conserva el código y sigue intentando', async () => {
    await open();
    await wait(3000);
    http.expectOne(`${API}/api/device/pairing/uno/claim`).error(new ProgressEvent('error'));
    await wait(0);
    expect(text()).toContain('Sin internet. Seguimos intentando.');
    expect(text()).toContain('358 651');

    await wait(3000);
    http.expectOne(`${API}/api/device/pairing/uno/claim`).flush({ linked: false });
    await wait(0);
    expect(text()).not.toContain('Sin internet');
  });

  it('al salir de la pantalla deja de preguntar', async () => {
    await open();
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(10_000);

    http.verify();
  });

  it('en un navegador se puede regresar a entrar con usuario', async () => {
    await open();

    expect(text()).toContain('No es una tele');
  });

  it('en la app de una tele ofrece abrirse sola, hasta que se le permite', async () => {
    const opensAlone = signal(false);
    const askToOpenAlone = vi.fn(() => Promise.resolve());
    await open({ opensAlone, askToOpenAlone });
    expect(text()).not.toContain('No es una tele');

    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();
    expect(askToOpenAlone).toHaveBeenCalledOnce();

    opensAlone.set(true);
    await wait(0);
    expect(text()).toContain('Se abrirá sola al encender la tele.');
    expect((fixture.nativeElement as HTMLElement).querySelector('button')).toBeNull();
  });
});
