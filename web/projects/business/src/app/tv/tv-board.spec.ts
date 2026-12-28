import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { apiInterceptor } from '../api/api.interceptor';
import { API_URL } from '../api-base-url';
import { TvOrder, TvState } from '../api/types';
import { LiveChanges } from '../shop/live-changes';
import { API, device, me } from '../testing/app-host';
import { FakeAudio } from '../testing/fake-audio';
import { Tv } from './tv';

const START = Date.parse('2026-12-27T03:00:00Z');
const at = (seconds: number): string => new Date(START + seconds * 1000).toISOString();

const open = (folio: number, customerName: string | null = null): TvOrder => ({
  id: `pedido-${String(folio)}`,
  folio,
  folioLetter: null,
  customerName,
  status: 'open',
  createdAt: at(folio - 1000),
  readyAt: null,
});
const ready = (folio: number, seconds: number, customerName: string | null = null): TvOrder => ({
  ...open(folio, customerName),
  status: 'ready',
  readyAt: at(seconds),
});

describe('El tablero de la tele', () => {
  let fixture: ComponentFixture<Tv>;
  let http: HttpTestingController;
  let announce: () => void;
  let hours: TvState['business']['opening'];
  let logoUrl: string | null;

  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const text = (selector = 'app-tv'): string =>
    (selector === 'app-tv' ? page() : page().querySelector(selector))?.textContent
      .replace(/\s+/g, ' ')
      .trim() ?? '';
  const numbers = (zone: string): readonly string[] =>
    Array.from(page().querySelectorAll(`.${zone} .number`), ({ textContent }) => textContent);
  const wait = async (seconds: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(seconds * 1000);
    fixture.detectChanges();
  };
  /** Contesta la lectura pendiente con lo que hay en ese momento. */
  const receive = async (...orders: readonly TvOrder[]): Promise<void> => {
    http.expectOne(`${API}/api/device/snapshot`).flush({
      serverTime: new Date().toISOString(),
      revision: 1,
      business: { name: 'Elotes Luna', logoUrl, timezone: 'America/Matamoros', opening: hours },
      orders,
    } satisfies TvState);
    await wait(0);
  };
  /** Algo cambió en otra pantalla. */
  const change = async (...orders: readonly TvOrder[]): Promise<void> => {
    announce();
    await receive(...orders);
  };
  /** Sin internet: falla todo lo que se pida durante ese rato. */
  const loseConnection = async (seconds: number): Promise<void> => {
    for (let second = 0; second < seconds; second++) {
      http
        .match(`${API}/api/device/snapshot`)
        .filter((request) => !request.cancelled)
        .forEach((request) => {
          request.error(new ProgressEvent('error'));
        });
      await wait(1);
    }
  };
  const start = async (...orders: readonly TvOrder[]): Promise<void> => {
    fixture = TestBed.createComponent(Tv);
    http.expectOne(`${API}/api/auth/me`).flush(me({ device: device('tv') }));
    await wait(0);
    await receive(...orders);
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: START });
    FakeAudio.install({ blocked: false });
    hours = null;
    logoUrl = null;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: API_URL, useValue: API },
        {
          provide: LiveChanges,
          useValue: {
            connect: (onChange: (revision: number | null) => void) => {
              announce = () => {
                onChange(null);
              };
              return () => undefined;
            },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('separa los que se preparan de los listos, con el más nuevo arriba', async () => {
    await start(open(42, 'Luis'), ready(40, -300, 'Brenda'), ready(41, -200, 'Karla'), open(43));

    expect(text('header')).toBe('Elotes Luna');
    expect(numbers('preparing')).toEqual(['42', '43']);
    expect(numbers('ready')).toEqual(['41', '40']);
    expect(text('.ready')).toContain('Karla');
  });

  it('sin pedidos dice qué va a salir ahí', async () => {
    await start();

    expect(text('.preparing')).toContain('No hay pedidos en espera');
    expect(text('.ready')).toContain('Cuando esté tu pedido, aquí sale tu número');
  });

  it('dice hasta qué hora está abierto, solo mientras está abierto', async () => {
    hours = { opensAt: at(-3600), closesAt: '2026-12-27T07:00:00Z' };
    await start();
    expect(text('header')).toContain('Abierto hasta la 1:00');

    hours = { opensAt: at(600), closesAt: '2026-12-27T07:00:00Z' };
    await change();
    expect(text('header')).toBe('Elotes Luna');
  });

  it('muestra el logo, y si no se puede bajar se queda con el nombre', async () => {
    logoUrl = 'https://fotos.ejemplo.test/logo-320.webp';
    await start();
    const logo = page().querySelector('header img');
    expect(logo?.getAttribute('src')).toBe(logoUrl);

    logo?.dispatchEvent(new Event('error'));
    await wait(0);
    expect(page().querySelector('header img')).toBeNull();
  });

  it('el que queda listo ocupa la pantalla 6 segundos, suena y entra a su columna', async () => {
    await start(open(42, 'Luis'), open(43, 'Ana'));
    await change(ready(42, 0, 'Luis'), open(43, 'Ana'));

    expect(text('.call')).toContain('¡Ya está listo!');
    expect(text('.call')).toContain('42Luis');
    expect(FakeAudio.notes).toBe(3);

    await wait(5.9);
    expect(page().querySelector('.call')).not.toBeNull();
    await wait(0.1);
    expect(page().querySelector('.call')).toBeNull();
    expect(numbers('ready')).toEqual(['42']);
  });

  it('recién encendida no anuncia lo que ya estaba listo', async () => {
    await start(ready(42, -5, 'Luis'));

    expect(page().querySelector('.call')).toBeNull();
    expect(numbers('ready')).toEqual(['42']);
  });

  it('los que se juntan mientras se anuncia otro salen en la misma pantalla', async () => {
    await start(open(1), open(2), open(3));
    await change(ready(1, 0), open(2), open(3));
    await wait(1);
    await change(ready(1, 0), ready(2, 1), open(3));
    await change(ready(1, 0), ready(2, 1), ready(3, 1));
    expect(numbers('call')).toEqual(['1']);

    await wait(5);
    expect(numbers('call')).toEqual(['2', '3']);
    expect(text('.call')).toContain('¡Ya están listos!');
    expect(FakeAudio.notes).toBe(6);

    await wait(6);
    expect(page().querySelector('.call')).toBeNull();
  });

  it('si cocina se arrepiente, deja de anunciarlo', async () => {
    await start(open(42));
    await change(ready(42, 0));
    await wait(1);
    await change(open(42));

    expect(page().querySelector('.call')).toBeNull();
    expect(numbers('preparing')).toEqual(['42']);

    // Listo otra vez: ahora sí hay que llamarlo.
    await change(ready(42, 2));
    expect(numbers('call')).toEqual(['42']);
  });

  it('si no caben, cambia de página cada 8 segundos y los listos no se van', async () => {
    const waiting = [1, 2, 3, 4, 5, 6, 7, 8].map((folio) =>
      open(folio, `Persona ${String(folio)}`),
    );
    await start(...waiting, ready(20, -300, 'Karla'));
    expect(numbers('preparing')).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(text('.preparing')).toContain('1 de 2');

    await wait(8);
    expect(numbers('preparing')).toEqual(['7', '8']);
    expect(text('.preparing')).toContain('2 de 2');
    expect(numbers('ready')).toEqual(['20']);

    http.match(`${API}/api/device/snapshot`);
    await wait(8);
    expect(numbers('preparing')).toHaveLength(6);
  });

  it('sin nombres, los números se acomodan en columnas y caben más', async () => {
    await start(...Array.from({ length: 16 }, (_, index) => open(index + 1)));

    expect(numbers('preparing')).toHaveLength(15);
    expect(text('.preparing')).toContain('1 de 2');
  });

  it('a los 30 segundos sin conexión manda al mostrador, y vuelve sola', async () => {
    await start(open(42, 'Luis'));
    await wait(9);
    await loseConnection(20);
    expect(numbers('preparing')).toEqual(['42']);

    await loseConnection(2);
    expect(text()).toContain('Pregunta en el mostrador');
    expect(text()).not.toContain('Luis');

    // Regresa después de 10 minutos. Lo que quedó listo hace rato no se anuncia; lo de ahorita, sí.
    await loseConnection(600);
    announce();
    await wait(3);
    await receive(ready(42, 60, 'Luis'), ready(43, 620, 'Ana'));
    expect(text()).not.toContain('Pregunta en el mostrador');
    expect(numbers('ready')).toEqual(['43', '42']);
    expect(numbers('call')).toEqual(['43']);
  });

  it('un servidor que no contesta también es estar sin conexión', async () => {
    await start(open(42));
    await wait(31);

    expect(text()).toContain('Pregunta en el mostrador');
  });

  it('al salir del reposo no enseña lo de anoche', async () => {
    await start(open(42));
    vi.setSystemTime(START + 8 * 3_600_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await wait(0);

    expect(text()).toContain('Conectando…');
    await receive(open(1));
    expect(numbers('preparing')).toEqual(['1']);
  });

  it('en un navegador que no deja sonar, pide un clic', async () => {
    FakeAudio.install({ blocked: true });
    await start(open(42));
    expect(text('header')).toContain('Haz clic para oír los avisos');

    document.body.click();
    await wait(0);
    expect(text('header')).not.toContain('Haz clic');
    await change(ready(42, 0));
    expect(FakeAudio.notes).toBe(3);
  });

  it('al cerrarse deja de preguntar', async () => {
    await start(open(42));
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(60_000);

    http.verify();
  });
});
