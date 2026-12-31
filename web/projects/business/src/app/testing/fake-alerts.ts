import { AlertsPlugin } from '../native/installed-alerts';

/** Android, con el permiso de avisar que la prueba decida. */
export class FakeAlerts implements AlertsPlugin {
  supported = true;
  allowed = true;
  token = 'direccion-1';
  following: string | null = null;
  /** Suena la tableta. */
  ringing = false;
  private readonly listeners = new Map<string, (alert: { pickup: string }) => void>();

  describe(): Promise<{ supported: boolean; allowed: boolean }> {
    return Promise.resolve({ supported: this.supported, allowed: this.allowed });
  }

  allow(): Promise<void> {
    this.allowed = true;
    return Promise.resolve();
  }

  follow({ device }: { readonly device: string }): Promise<{ token: string }> {
    this.following = device;
    return Promise.resolve({ token: this.token });
  }

  hush(): Promise<void> {
    this.ringing = false;
    return Promise.resolve();
  }

  forget(): Promise<void> {
    this.following = null;
    return Promise.resolve();
  }

  addListener(event: string, listener: (alert: { pickup: string }) => void): Promise<void> {
    this.listeners.set(event, listener);
    return Promise.resolve();
  }

  /** Tocan el aviso en la tableta. */
  open(pickup: string): void {
    this.listeners.get('opened')?.({ pickup });
  }

  /** Google le cambia la dirección. */
  renew(token: string): void {
    this.token = token;
    this.listeners.get('renewed')?.({ pickup: '' });
  }
}
