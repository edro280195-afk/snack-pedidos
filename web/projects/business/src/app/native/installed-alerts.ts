import { HttpClient } from '@angular/common/http';
import {
  computed,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
  untracked,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { OrderAlerts } from '../counter/pickups/order-alerts';
import { Session } from '../session/session';
import { ShopStore } from '../shop/shop-store';

/** OrderAlertsPlugin.java */
export interface AlertsPlugin {
  /** `supported` es falso sin los servicios de Google. */
  describe(): Promise<{ readonly supported: boolean; readonly allowed: boolean }>;
  allow(): Promise<void>;
  /** @returns La dirección con la que el servidor llama a esta tableta. */
  follow(options: { readonly device: string }): Promise<{ readonly token: string }>;
  hush(): Promise<void>;
  forget(): Promise<void>;
  addListener(event: 'renewed', onRenewed: () => void): Promise<unknown>;
  addListener(
    event: 'opened',
    onOpened: (alert: { readonly pickup: string }) => void,
  ): Promise<unknown>;
}

export const ALERTS_PLUGIN = new InjectionToken<AlertsPlugin>('OrderAlerts');

/** Mantiene al día con el servidor si a esta tableta se le puede llamar aunque esté dormida. */
@Injectable()
export class InstalledAlerts extends OrderAlerts {
  private readonly http = inject(HttpClient);
  private readonly plugin = inject(ALERTS_PLUGIN);
  private readonly session = inject(Session);
  private readonly shop = inject(ShopStore);

  private readonly registered = signal(false);
  private readonly missing = signal(false);
  readonly on = this.registered.asReadonly();
  readonly blocked = this.missing.asReadonly();
  readonly opened = signal<string | null>(null);

  /** El mostrador que es esta tableta. Nulo si es otra cosa o no está vinculada. */
  private readonly counter = computed(() => {
    const device = this.session.device();
    return device?.role === 'counter' ? device.id : null;
  });

  /** Lo último que supo el servidor, para no repetirlo. */
  private known: string | null = null;
  private last: Promise<void> = Promise.resolve();

  constructor() {
    super();
    effect(() => {
      const isReady = this.session.state() === 'ready';
      this.counter();
      this.shop.online();
      if (isReady) {
        this.review();
      }
    });
    void this.plugin.addListener('opened', ({ pickup }) => {
      this.opened.set(pickup);
    });
    void this.plugin.addListener('renewed', () => {
      this.review();
    });
    // El permiso se puede quitar o dar en los ajustes de Android.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.review();
      }
    });
  }

  hush(): void {
    void this.plugin.hush();
  }

  async allow(): Promise<void> {
    await this.plugin.allow();
    this.review();
  }

  /** Una revisión a la vez. Si falla, se repite al volver el internet o al abrir la app. */
  private review(): void {
    this.last = this.last.then(() => this.check()).catch(() => undefined);
  }

  private async check(): Promise<void> {
    if (untracked(this.session.state) !== 'ready') {
      return;
    }

    const device = untracked(this.counter);
    if (device === null) {
      this.known = null;
      this.registered.set(false);
      this.missing.set(false);
      await this.plugin.forget();
      return;
    }

    const { supported, allowed } = await this.plugin.describe();
    if (!supported) {
      return;
    }

    if (!allowed) {
      await this.turnOff();
      return;
    }

    this.missing.set(false);
    const { token } = await this.plugin.follow({ device });
    const current = `${device} ${token}`;
    if (this.known !== current) {
      const { on } = await firstValueFrom(
        this.http.put<{ readonly on: boolean }>('/api/device/alerts', { token }),
      );
      this.known = current;
      this.registered.set(on);
    }
  }

  /** Android ya no deja avisar: el servidor no debe contar con esta tableta dormida. */
  private async turnOff(): Promise<void> {
    this.known = null;
    this.registered.set(false);
    const { wanted } = await firstValueFrom(
      this.http.delete<{ readonly wanted: boolean }>('/api/device/alerts'),
    );
    this.missing.set(wanted);
  }
}
