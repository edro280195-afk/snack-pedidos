import { inject, Injectable, signal } from '@angular/core';
import { Session } from '../../session/session';

const USUAL_MINUTES = 15;

/** En cuántos minutos se quedó la última vez. Es la propuesta para el siguiente pedido: casi siempre es la misma. */
@Injectable({ providedIn: 'root' })
export class PickupPace {
  private readonly session = inject(Session);
  private readonly saved = signal(this.read());

  readonly minutes = this.saved.asReadonly();

  private get key(): string {
    return `antojo:minutos:${this.session.device()?.id ?? ''}`;
  }

  remember(minutes: number): void {
    this.saved.set(minutes);
    localStorage.setItem(this.key, String(minutes));
  }

  private read(): number {
    return Number(localStorage.getItem(this.key)) || USUAL_MINUTES;
  }
}
