import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { PinPad } from './pin-pad';
import { ProblemNote } from './problem-note';

/** Pide el PIN dos veces para que nadie guarde uno mal tecleado. */
@Component({
  selector: 'app-pin-setup',
  imports: [PinPad, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      justify-items: center;
      gap: 20px;
      text-align: center;
    }

    /* Lugar apartado: el aviso no debe mover los botones a medio toque. */
    app-problem-note {
      min-height: 56px;
    }

    p {
      font-size: 20px;
      font-weight: 700;
    }
  `,
  template: `
    <p aria-live="polite">{{ first() ? 'Repítelo' : 'Elige 4 números' }}</p>
    <app-pin-pad [disabled]="busy()" (completed)="next($event)" />
    <app-problem-note [message]="mismatch() ? 'No coinciden. Empieza de nuevo.' : problem()" />
  `,
})
export class PinSetup {
  readonly busy = input(false);
  readonly problem = input<string | null>(null);
  readonly chosen = output<string>();

  private readonly pad = viewChild.required(PinPad);
  protected readonly first = signal('');
  protected readonly mismatch = signal(false);

  constructor() {
    // Si el servidor lo rechaza, se vuelve a elegir desde el principio.
    effect(() => {
      if (this.problem()) {
        this.restart();
      }
    });
  }

  protected next(pin: string): void {
    this.mismatch.set(false);
    if (!this.first()) {
      this.first.set(pin);
      this.pad().clear();
    } else if (this.first() === pin) {
      this.chosen.emit(pin);
    } else {
      this.restart();
      this.mismatch.set(true);
    }
  }

  private restart(): void {
    this.first.set('');
    this.pad().clear();
  }
}
