import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { apiInterceptor } from '../api/api.interceptor';
import { DeviceRole, Me, MeDevice, MePerson, Permission } from '../api/types';
import { API_URL } from '../api-base-url';
import { routes } from '../app.routes';
import { CUSTOMER_PAGE_URL } from '../customer-url';
import { Session } from '../session/session';
import { LiveChanges } from '../shop/live-changes';

export const API = 'https://api.ejemplo.test';

const OWNER_PERMISSIONS: readonly Permission[] = [
  'sell',
  'manage_operation',
  'see_reports',
  'manage_business',
];

export function person(changes: Partial<MePerson> = {}): MePerson {
  return {
    id: 'persona-ana',
    name: 'Ana',
    color: 'elote',
    role: 'owner',
    signedInWith: 'password',
    hasUser: true,
    hasPin: true,
    mustChangePassword: false,
    permissions: OWNER_PERMISSIONS,
    ...changes,
  };
}

export const cashier = (changes: Partial<MePerson> = {}): MePerson =>
  person({
    id: 'persona-beto',
    name: 'Beto',
    role: 'cashier',
    signedInWith: 'pin',
    hasUser: false,
    permissions: ['sell'],
    ...changes,
  });

export const manager = (changes: Partial<MePerson> = {}): MePerson =>
  person({
    id: 'persona-luis',
    name: 'Luis',
    role: 'manager',
    permissions: ['sell', 'manage_operation', 'see_reports'],
    ...changes,
  });

export const device = (role: DeviceRole): MeDevice => ({
  id: `equipo-${role}`,
  name: 'Barra',
  role,
});

export const NOBODY: Me = { business: null, device: null, person: null };

export function me(changes: Partial<Me>): Me {
  return {
    business: {
      name: 'Elotes Luna',
      slug: 'elotes-luna',
      timezone: 'America/Matamoros',
      pinEnabled: true,
    },
    device: null,
    person: null,
    ...changes,
  };
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

/** La app con sus rutas y guardias de verdad. Lo único simulado son las respuestas del servidor. */
export class AppHost {
  readonly http = TestBed.inject(HttpTestingController);
  private readonly router = TestBed.inject(Router);

  private constructor(
    private readonly harness: RouterTestingHarness,
    /** Avisa a la app que algo cambió en otra pantalla, como lo haría la conexión en vivo. */
    readonly announce: () => void,
  ) {}

  static async open(path: string, current: Me): Promise<AppHost> {
    // jsdom conoce <dialog>, pero no sabe abrirlo.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
      this.setAttribute('open', '');
    };
    let notify: () => void = () => undefined;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        provideRouter(routes, withComponentInputBinding()),
        { provide: API_URL, useValue: API },
        { provide: CUSTOMER_PAGE_URL, useValue: 'https://pedido.ejemplo.test' },
        {
          provide: LiveChanges,
          useValue: {
            connect: (onChange: (revision: number | null) => void) => {
              notify = () => {
                onChange(null);
              };
              return () => undefined;
            },
          },
        },
      ],
    });
    // En la app la crea el componente raíz, antes que cualquier pantalla.
    TestBed.inject(Session);
    const harness = await RouterTestingHarness.create();
    const opening = harness.navigateByUrl(path);
    const host = new AppHost(harness, () => {
      notify();
    });
    await host.answer('GET', '/api/auth/me', current);
    await opening;
    await host.settle();
    return host;
  }

  get path(): string {
    return this.router.url;
  }

  get page(): HTMLElement {
    return this.harness.fixture.nativeElement as HTMLElement;
  }

  get text(): string {
    return this.page.textContent.replace(/\s+/g, ' ');
  }

  /** Deja correr lo pendiente y espera a que abra la pantalla. No espera al servidor: eso lo decide cada prueba. */
  async settle(): Promise<void> {
    await tick();
    for (let turn = 0; turn < 500 && this.router.currentNavigation(); turn++) {
      await tick();
    }

    this.harness.detectChanges();
    await tick();
    this.harness.detectChanges();
  }

  /** Contesta la llamada pendiente y regresa lo que mandó la app. */
  async answer(method: string, path: string, body: object | null = null): Promise<unknown> {
    const call = this.http.expectOne({ method, url: API + path });
    call.flush(body);
    await this.settle();
    return call.request.body;
  }

  async reject(
    method: string,
    path: string,
    status: number,
    code: string,
    title: string,
  ): Promise<void> {
    this.http
      .expectOne({ method, url: API + path })
      .flush({ code, title }, { status, statusText: 'Error' });
    await this.settle();
  }

  async click(label: string): Promise<void> {
    this.control(label).click();
    await this.settle();
  }

  async write(label: string, value: string): Promise<void> {
    const field = Array.from(this.page.querySelectorAll('label')).find((item) =>
      item.textContent.trim().startsWith(label),
    );
    const input = field?.control;
    if (!(input instanceof HTMLInputElement)) {
      throw new Error(`No hay un campo "${label}".`);
    }

    input.value = value;
    input.dispatchEvent(new Event('input'));
    await this.settle();
  }

  async pressPin(pin: string): Promise<void> {
    for (const key of pin) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key }));
    }

    await this.settle();
  }

  /** Botón o enlace por su texto. Con una hoja abierta, solo se puede tocar lo de esa hoja. */
  control(label: string): HTMLButtonElement | HTMLAnchorElement {
    const reachable = Array.from(this.page.querySelectorAll('dialog[open]')).at(-1) ?? this.page;
    const found = Array.from(
      reachable.querySelectorAll<HTMLButtonElement | HTMLAnchorElement>('button, a'),
    ).find((item) => item.textContent.replace(/\s+/g, ' ').trim().includes(label));
    if (!found) {
      throw new Error(`No hay un botón "${label}" en: ${this.text}`);
    }

    return found;
  }
}
