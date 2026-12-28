import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TvState } from '../api/types';
import { Session } from '../session/session';
import { LiveChanges } from '../shop/live-changes';
import { TvCalls } from './tv-calls';

/** Aunque la conexión en vivo falle, nada tarda más que esto en verse. */
const READ_EVERY_MS = 10_000;
const RETRY_MS = 3_000;
const READ_TIMEOUT_MS = 8_000;

/** Con datos más viejos que esto se puede mandar a alguien por un pedido que ya no está. */
const LOST_AFTER_MS = 30_000;

/** El tablero de la tele, siempre completo. Se recupera solo: nadie tiene que tocar nada. */
@Injectable()
export class TvFeed {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly calls = inject(TvCalls);
  private readonly latest = signal<TvState | null>(null);
  private readonly isLost = signal(false);

  /** Vacío mientras llega el primero. */
  readonly state = this.latest.asReadonly();

  /** Lleva demasiado sin contestación: lo que tiene ya no es de fiar. */
  readonly lost = this.isLost.asReadonly();

  private isOpen = true;
  private isReading = false;
  private readAgain = false;
  private lastAnswerAt = 0;
  private nextRead: ReturnType<typeof setTimeout> | undefined;
  private losing: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const disconnect = inject(LiveChanges).connect(() => void this.read());
    const onOnline = (): void => void this.read();
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') {
        this.wakeUp();
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      this.isOpen = false;
      disconnect();
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      clearTimeout(this.nextRead);
      clearTimeout(this.losing);
    });
    this.expectAnswer();
    void this.read();
  }

  private async read(): Promise<void> {
    if (this.isReading) {
      this.readAgain = true;
      return;
    }

    clearTimeout(this.nextRead);
    this.isReading = true;
    this.readAgain = false;
    let wait = RETRY_MS;
    try {
      this.receive(
        await firstValueFrom(
          this.http.get<TvState>('/api/device/snapshot', { timeout: READ_TIMEOUT_MS }),
        ),
      );
      wait = READ_EVERY_MS;
    } catch {
      // Se vuelve a intentar. Si no contesta en un rato, la pantalla deja de mostrar lo viejo.
    }

    this.isReading = false;
    this.readLater(wait);
  }

  private readLater(wait: number): void {
    if (this.isOpen) {
      // Si algo cambió mientras se leía, lo recibido pudo quedar atrás.
      this.nextRead = setTimeout(() => void this.read(), this.readAgain ? 0 : wait);
    }
  }

  private receive(now: TvState): void {
    if (!this.isOpen) {
      return;
    }

    this.calls.review(this.latest(), now);
    this.latest.set(now);
    this.lastAnswerAt = Date.now();
    this.expectAnswer();
    void this.session.catchUp();
  }

  private expectAnswer(): void {
    this.isLost.set(false);
    clearTimeout(this.losing);
    this.losing = setTimeout(() => {
      this.isLost.set(true);
    }, LOST_AFTER_MS);
  }

  /** Con la tele apagada los relojes se detienen: al volver no se enseña lo de anoche. */
  private wakeUp(): void {
    if (Date.now() - this.lastAnswerAt > LOST_AFTER_MS) {
      this.latest.set(null);
    }

    void this.read();
  }
}
