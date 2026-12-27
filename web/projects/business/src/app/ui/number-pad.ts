import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  model,
} from '@angular/core';
import { pressKey, readAmount } from './amount-text';

/** Teclado para cantidades. Escribir números siempre es aquí, para que no salga el teclado de la tableta. */
@Component({
  selector: 'app-number-pad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'onKey($event)' },
  styles: `
    :host {
      display: grid;
      gap: 12px;
      width: 100%;
      max-width: 360px;
    }

    output {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      min-height: 68px;
      padding: 0 20px;
      border-radius: var(--radius-m);
      box-shadow: inset 0 0 0 2px var(--linea);
      font: 400 38px/1 var(--font-display);
      overflow-wrap: anywhere;
    }

    .empty {
      color: var(--gris);
    }

    .keys {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
    }

    button {
      min-height: 60px;
      border-radius: var(--radius-m);
      background: var(--agua-suave);
      font-size: 26px;
      font-weight: 800;
      transition: transform var(--motion);
    }

    button:active {
      background: var(--agua);
      transform: scale(0.96);
    }

    .erase {
      font-size: 17px;
    }

    .erase:disabled {
      opacity: 0.45;
    }
  `,
  template: `
    <output [class.empty]="text() === ''" [attr.aria-label]="label()">{{ shown() }}</output>
    <div class="keys">
      @for (key of keys; track key) {
        <button type="button" (click)="press(key)">{{ key }}</button>
      }
      @if (whole()) {
        <span></span>
      } @else {
        <button type="button" aria-label="Punto" (click)="press('.')">.</button>
      }
      <button type="button" (click)="press('0')">0</button>
      <button type="button" class="erase" [disabled]="text() === ''" (click)="erase()">
        Borrar
      </button>
    </div>
  `,
})
export class NumberPad {
  readonly label = input.required<string>();
  readonly amount = model.required<number | null>();

  /** Piezas en vez de pesos: sin centavos ni signo. */
  readonly whole = input(false);

  /** Kilos o bolsas: con decimales y sin signo. */
  readonly plain = input(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  /**
   * Conserva "12." mientras se escriben los centavos. Una cantidad que llegó por fuera es una propuesta: el primer
   * número que se toca la reemplaza.
   */
  private readonly entry = linkedSignal<number | null, { text: string; proposed: boolean }>({
    source: this.amount,
    computation: (amount, previous) =>
      previous && readAmount(previous.value.text) === amount
        ? previous.value
        : { text: amount === null ? '' : String(amount), proposed: amount !== null },
  });
  protected readonly text = computed(() => this.entry().text);
  protected readonly shown = computed(() => {
    const text = this.text() === '' ? '0' : this.text();
    const [whole, cents] = text.split('.') as [string, string?];
    const grouped = Number(whole).toLocaleString('es-MX');
    const complete = cents === undefined ? grouped : `${grouped}.${cents}`;
    return this.whole() || this.plain() ? complete : `$${complete}`;
  });

  protected press(key: string): void {
    this.write(pressKey(this.entry().proposed ? '' : this.text(), key));
  }

  protected erase(): void {
    this.write(this.entry().proposed ? '' : this.text().slice(0, -1));
  }

  protected onKey(event: KeyboardEvent): void {
    const isTyping =
      event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey || event.altKey;
    if (isTyping || !this.isOnTop()) {
      return;
    }

    if (/^\d$/.test(event.key) || (event.key === '.' && !this.whole())) {
      this.press(event.key);
    } else if (event.key === 'Backspace') {
      this.erase();
    }
  }

  private write(text: string): void {
    this.entry.set({ text, proposed: false });
    this.amount.set(readAmount(text));
  }

  /** Con una hoja abierta encima, el teclado de atrás no escucha. */
  private isOnTop(): boolean {
    const top = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
    return top?.contains(this.host) ?? true;
  }
}
