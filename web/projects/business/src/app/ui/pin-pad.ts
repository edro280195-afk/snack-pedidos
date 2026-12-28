import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

export const PIN_LENGTH = 4;

/** Teclado de PIN. También acepta un teclado físico. Los números viven solo aquí; quien lo usa los borra con clear(). */
@Component({
  selector: 'app-pin-pad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)' },
  styleUrl: './pin-pad.css',
  template: `
    <div class="dots" role="status" [attr.aria-label]="progress()">
      @for (position of positions; track position) {
        <span [class.filled]="position < pin().length"></span>
      }
    </div>
    <div class="keys">
      @for (digit of digits; track digit) {
        <button type="button" class="key" [disabled]="disabled()" (click)="press(digit)">
          {{ digit }}
        </button>
      }
      <button type="button" class="key zero" [disabled]="disabled()" (click)="press('0')">0</button>
      <button
        type="button"
        class="key erase"
        [disabled]="disabled() || pin().length === 0"
        (click)="erase()"
      >
        Borrar
      </button>
    </div>
  `,
})
export class PinPad {
  readonly disabled = input(false);
  readonly completed = output<string>();

  protected readonly pin = signal('');
  protected readonly digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  protected readonly positions = Array.from({ length: PIN_LENGTH }, (_, index) => index);
  protected readonly progress = computed(
    () => `${String(this.pin().length)} de ${String(PIN_LENGTH)} números`,
  );

  clear(): void {
    this.pin.set('');
  }

  protected press(digit: string): void {
    if (this.disabled() || this.pin().length >= PIN_LENGTH) {
      return;
    }

    this.pin.update((pin) => pin + digit);
    if (this.pin().length === PIN_LENGTH) {
      this.completed.emit(this.pin());
    }
  }

  protected erase(): void {
    this.pin.update((pin) => pin.slice(0, -1));
  }

  protected onKey(event: KeyboardEvent): void {
    const isTyping =
      event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey || event.altKey;
    if (isTyping || this.disabled()) {
      return;
    }

    if (/^\d$/.test(event.key)) {
      this.press(event.key);
    } else if (event.key === 'Backspace') {
      this.erase();
    }
  }
}
