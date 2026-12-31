import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { apiInterceptor } from '../api/api.interceptor';
import { Me } from '../api/types';
import { API_URL } from '../api-base-url';
import { routes } from '../app.routes';
import { OrderAlerts } from '../counter/pickups/order-alerts';
import { CUSTOMER_PAGE_URL } from '../customer-url';
import { ALERTS_PLUGIN, AlertsPlugin, InstalledAlerts } from '../native/installed-alerts';
import { TabletVault } from '../native/tablet-vault';
import { SafeStore } from '../session/safe-store';
import { Session } from '../session/session';
import { LiveChanges } from '../shop/live-changes';
import { ShopVault } from '../shop/shop-vault';
import { OPEN_MAP } from 'shared';
import { FakeMap } from '../../../../shared/src/lib/map/testing/fake-map';
import { MemorySafe } from './memory-safe';
import { NodeDatabases } from './node-database';

export { cashier, device, manager, me, NOBODY, person } from './people';

export const API = 'https://api.ejemplo.test';

/** Lo que queda en la tableta aunque se reinicie. */
export interface Tablet {
  readonly safe: MemorySafe;
  readonly databases: NodeDatabases;
  /** Los avisos con la pantalla apagada. */
  readonly alerts?: AlertsPlugin;
  /** Se abre sin internet. */
  readonly offline?: boolean;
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
    /** El último mapa que se abrió. */
    readonly map: FakeMap,
  ) {}

  /** Con almacén seguro es la app instalada en una tableta; sin él, un navegador. */
  static async open(path: string, current: Me, tablet: Tablet | null = null): Promise<AppHost> {
    // jsdom conoce <dialog>, pero no sabe abrirlo.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
      this.setAttribute('open', '');
    };
    let notify: () => void = () => undefined;
    const map = new FakeMap();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        provideRouter(routes, withComponentInputBinding()),
        { provide: API_URL, useValue: API },
        { provide: OPEN_MAP, useValue: map.open },
        { provide: CUSTOMER_PAGE_URL, useValue: 'https://pedido.ejemplo.test' },
        ...(tablet === null
          ? []
          : [
              { provide: SafeStore, useValue: tablet.safe },
              { provide: ShopVault, useValue: new TabletVault(tablet.databases.open) },
            ]),
        ...(tablet?.alerts === undefined
          ? []
          : [
              { provide: ALERTS_PLUGIN, useValue: tablet.alerts },
              { provide: OrderAlerts, useClass: InstalledAlerts },
            ]),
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
    const host = new AppHost(
      harness,
      () => {
        notify();
      },
      map,
    );
    if (tablet?.offline === true) {
      host.fail('GET', '/api/auth/me');
    } else {
      await host.answer('GET', '/api/auth/me', current);
    }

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

  /** Va a otra dirección sin esperar a que abra: su guardia puede estar preguntando algo. */
  go(path: string): void {
    void this.router.navigateByUrl(path);
  }

  /** Una pantalla que pregunta algo antes de dejar que se vayan de ella. */
  async waitForSheet(): Promise<void> {
    for (let turn = 0; turn < 500 && !this.page.querySelector('dialog[open]'); turn++) {
      await tick();
      this.harness.detectChanges();
    }
  }

  /** Contesta lo que pregunta una guardia. La pantalla no abre hasta entonces. */
  async answerGuard(path: string, body: object, status = 200): Promise<void> {
    let calls = this.http.match(API + path);
    for (let turn = 0; turn < 500 && calls.length === 0; turn++) {
      await tick();
      calls = this.http.match(API + path);
    }

    calls[0].flush(body, { status, statusText: status === 200 ? 'OK' : 'Error' });
    await this.settle();
  }

  /** Sin internet. */
  fail(method: string, path: string): void {
    this.http.expectOne({ method, url: API + path }).error(new ProgressEvent('error'));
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
