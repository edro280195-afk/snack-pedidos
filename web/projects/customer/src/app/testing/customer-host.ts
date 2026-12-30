import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Catalog } from 'shared';
import example from '../../../../../../rules/shop.json';
import { API_URL } from '../api-base-url';
import { routes } from '../app.routes';
import { Phone, READ_PHONE } from '../notices/phone';
import { Push, PushAnswer } from '../notices/push';
import { LiveListener, LiveOrder } from '../order/live-order';
import { OrderPageData, PageItem } from '../order/order-page.types';

const API = 'https://api.ejemplo.test';

/** El menú de la tienda de ejemplo que usan los casos compartidos con la API. */
export const EXAMPLE_MENU = example.state.catalog as unknown as Catalog;

export const pageItem = (changes: Partial<PageItem> = {}): PageItem => ({
  id: 'elote',
  name: 'Elote en vaso',
  photoId: null,
  photoColor: null,
  artKey: 'elote',
  unitPrice: 55,
  requestState: 'none',
  rejectReason: null,
  options: [
    { name: 'Chico', kind: 'choice' },
    { name: 'Chile', kind: 'remove' },
  ],
  ...changes,
});

export const examplePage = (changes: Partial<OrderPageData> = {}): OrderPageData => ({
  serverTime: '2026-12-27T02:00:00Z',
  store: { name: 'Elotes Luna', photosUrl: 'https://fotos.ejemplo.test', pushKey: 'BAAA' },
  order: {
    folio: 12,
    folioLetter: null,
    status: 'open',
    ahead: 4,
    started: false,
    readyAt: null,
    total: 55,
    balance: 55,
    items: [pageItem()],
  },
  notices: false,
  canAddMore: true,
  menuRevision: 3,
  menu: EXAMPLE_MENU,
  ...changes,
});

class FakeLive {
  listener: LiveListener | null = null;
  closed = 0;

  connect(_: unknown, listener: LiveListener): () => void {
    this.listener = listener;
    return () => {
      this.closed++;
    };
  }
}

class FakePush {
  answer: PushAnswer = 'on';
  readonly calls: string[] = [];

  turnOn(link: { readonly business: string }, storeKey: string): Promise<PushAnswer> {
    this.calls.push(`${link.business} ${storeKey}`);
    return Promise.resolve(this.answer);
  }

  turnOff(link: { readonly business: string }): Promise<void> {
    this.calls.push(`quitar ${link.business}`);
    return Promise.resolve();
  }
}

/** La página del cliente con una API en memoria. */
export class CustomerHost {
  page: OrderPageData = examplePage();

  /** Cómo contesta la API a lo que no es leer el pedido. */
  readonly answers = new Map<string, { readonly status: number; readonly body: object | null }>();
  readonly calls: { readonly method: string; readonly path: string; readonly body: unknown }[] = [];
  network: 'ok' | 'down' = 'ok';

  private constructor(
    private readonly http: HttpTestingController,
    private readonly harness: RouterTestingHarness,
    readonly live: FakeLive,
    readonly push: FakePush,
  ) {}

  static async open(
    url: string,
    setUp: (host: CustomerHost) => void = () => undefined,
    phone: () => Phone = () => ({ way: 'ready', isApple: false, delaysNotices: false }),
  ): Promise<CustomerHost> {
    const live = new FakeLive();
    const push = new FakePush();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(routes, withComponentInputBinding()),
        { provide: API_URL, useValue: API },
        { provide: READ_PHONE, useValue: phone },
        { provide: LiveOrder, useValue: live },
        { provide: Push, useValue: push },
      ],
    });
    const host = new CustomerHost(
      TestBed.inject(HttpTestingController),
      await RouterTestingHarness.create(),
      live,
      push,
    );
    setUp(host);
    await host.harness.navigateByUrl(url);
    await host.settle();
    return host;
  }

  get text(): string {
    return this.element.textContent.replace(/\s+/g, ' ');
  }

  get element(): HTMLElement {
    return this.harness.fixture.nativeElement as HTMLElement;
  }

  get url(): string {
    return TestBed.inject(Router).url;
  }

  button(name: string): HTMLButtonElement | undefined {
    return [...this.element.querySelectorAll('button')].find((button) =>
      button.textContent.replace(/\s+/g, ' ').trim().startsWith(name),
    );
  }

  async tap(name: string): Promise<void> {
    const button = this.button(name);
    if (button === undefined) {
      throw new Error(`No hay botón "${name}" en: ${this.text}`);
    }

    button.click();
    await this.settle();
  }

  async visit(url: string): Promise<void> {
    await this.harness.navigateByUrl(url);
    await this.settle();
  }

  /** Lo que manda la API en vivo. */
  async announce(reload: boolean, ahead: number | null = null): Promise<void> {
    this.live.listener?.changed({ reload, ahead });
    await this.settle();
  }

  callsTo(method: string, end: string): readonly unknown[] {
    return this.calls
      .filter((call) => call.method === method && call.path.endsWith(end))
      .map((call) => call.body);
  }

  async settle(): Promise<void> {
    let quiet = 0;
    while (quiet < 3) {
      const calls = this.http.match(() => true);
      calls.forEach((call) => {
        this.answer(call);
      });
      quiet = calls.length > 0 ? 0 : quiet + 1;
      await this.harness.fixture.whenStable();
    }
  }

  private answer(call: TestRequest): void {
    const { method, urlWithParams } = call.request;
    const body: unknown = call.request.body;
    const path = urlWithParams.slice(`${API}/api/public`.length);
    this.calls.push({ method, path, body });
    if (this.network === 'down') {
      call.error(new ProgressEvent('error'));
      return;
    }

    const answer = [...this.answers].find(([key]) => `${method} ${path}`.startsWith(key))?.[1];
    if (answer !== undefined) {
      call.flush(answer.body, { status: answer.status, statusText: String(answer.status) });
    } else if (method === 'GET' && path.includes('/orders/')) {
      const known = path.endsWith(`menu=${String(this.page.menuRevision)}`);
      call.flush({ ...this.page, menu: known ? null : this.page.menu });
    } else {
      call.flush(null, { status: 204, statusText: 'Sin contenido' });
    }
  }
}
