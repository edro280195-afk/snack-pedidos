import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

/** Lo que se separa de su botón y de la orilla de la pantalla. */
const GAP = 10;
const MARGIN = 12;

/**
 * Un "?" junto a lo que se captura. En celular y tableta abre al tocarlo; en computadora, también al pasar el cursor o
 * al llegar con el teclado. Se cierra al tocar fuera, con Escape o con otro toque.
 */
@Component({
  selector: 'al-help',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(pointerenter)': 'hover($event, true)',
    '(pointerleave)': 'hover($event, false)',
  },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }

    button {
      --lift: 2px;
      --face: var(--agua-suave);

      position: relative;
      width: 28px;
      height: 28px;
      padding: 0;
      border-radius: 50%;
      font: 800 17px/1 var(--font-text);
    }

    /* Se ve chico, pero se atina con el dedo. */
    button::before {
      position: absolute;
      inset: -9px -10px;
      content: '';
    }

    button[aria-expanded='true'] {
      --face: var(--azul);
      --edge: var(--canto-azul);

      color: var(--blanco);
    }

    .bubble {
      position: fixed;
      inset: auto;
      z-index: 10;
      width: max-content;
      max-width: min(320px, 100vw - 24px);
      margin: 0;
      padding: 12px 16px;
      overflow: visible;
      border: 0;
      border-radius: var(--radius-m);
      background: var(--tinta);
      box-shadow: 0 6px 20px rgb(16 26 51 / 30%);
      color: var(--blanco);
      font: 500 17px/1.4 var(--font-text);
      text-align: left;
    }

    .bubble:empty {
      display: none;
    }

    /* La puntita que dice de qué botón salió. */
    .bubble::after {
      position: absolute;
      top: -6px;
      left: var(--tail);
      width: 14px;
      height: 14px;
      border-radius: 3px;
      background: inherit;
      content: '';
      transform: translateX(-50%) rotate(45deg);
    }

    .bubble.above::after {
      top: auto;
      bottom: -6px;
    }
  `,
  template: `
    <button
      #button
      type="button"
      class="key"
      [attr.aria-label]="'Ayuda: ' + about()"
      [attr.aria-expanded]="open()"
      (click)="toggle()"
      (focus)="focus()"
      (blur)="close()"
    >
      ?
    </button>
    <div
      #bubble
      class="bubble"
      popover="manual"
      role="status"
      [class.above]="above()"
      [textContent]="open() ? text() : ''"
    ></div>
  `,
})
export class Help {
  /** De qué se trata, para quien usa lector de pantalla: "Precio". */
  readonly about = input.required<string>();
  readonly text = input.required<string>();

  /** Asomada se va al quitar el cursor. Fija se queda hasta que la cierren. */
  private readonly state = signal<'closed' | 'peek' | 'pinned'>('closed');
  protected readonly open = computed(() => this.state() !== 'closed');
  protected readonly above = signal(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild.required<ElementRef<HTMLElement>>('button');
  private readonly bubble = viewChild.required<ElementRef<HTMLElement>>('bubble');

  /** Lo que se escucha de la página solo mientras está abierta. */
  private listening = new AbortController();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.listening.abort();
    });
  }

  protected toggle(): void {
    if (this.state() === 'pinned') {
      this.close();
    } else {
      this.show('pinned');
    }
  }

  protected hover(event: PointerEvent, inside: boolean): void {
    // Un dedo también "entra" y "sale", pero para él está el toque.
    if (event.pointerType !== 'mouse') {
      return;
    }

    if (inside && this.state() === 'closed') {
      this.show('peek');
    } else if (!inside && this.state() === 'peek') {
      this.close();
    }
  }

  protected focus(): void {
    if (this.state() === 'closed' && this.button().nativeElement.matches(':focus-visible')) {
      this.show('peek');
    }
  }

  protected close(): void {
    if (!this.open()) {
      return;
    }

    this.listening.abort();
    this.state.set('closed');
    const bubble = this.bubble().nativeElement;
    if ('hidePopover' in bubble && bubble.matches(':popover-open')) {
      bubble.hidePopover();
    }
  }

  private show(state: 'peek' | 'pinned'): void {
    const wasOpen = this.open();
    this.state.set(state);
    if (wasOpen) {
      return;
    }

    // Se escribe antes de medirla. En la capa de arriba no la tapa ni la recorta nada, ni la hoja abierta.
    const bubble = this.bubble().nativeElement;
    bubble.textContent = this.text();
    if ('showPopover' in bubble) {
      bubble.showPopover();
    }

    this.place();
    this.listen();
  }

  private listen(): void {
    this.listening = new AbortController();
    const options = { signal: this.listening.signal, capture: true };
    const place = (): void => {
      this.place();
    };
    window.addEventListener('scroll', place, options);
    window.addEventListener('resize', place, options);
    window.visualViewport?.addEventListener('resize', place, options);
    document.addEventListener(
      'pointerdown',
      ({ target }) => {
        if (!(target instanceof Node && this.host.nativeElement.contains(target))) {
          this.close();
        }
      },
      options,
    );
    document.addEventListener(
      'keydown',
      (event) => {
        // Solo cierra la ayuda: la hoja donde está se queda abierta.
        if (event.key === 'Escape') {
          event.preventDefault();
          this.close();
        }
      },
      options,
    );
  }

  /** Debajo de su botón, o arriba si no cabe. El teclado del celular también quita lugar. */
  private place(): void {
    const bubble = this.bubble().nativeElement;
    const button = this.button().nativeElement.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = bubble;
    const view = window.visualViewport;
    const floor = view ? view.offsetTop + view.height : window.innerHeight;
    const center = button.left + button.width / 2;
    const left = Math.max(
      MARGIN,
      Math.min(center - width / 2, document.documentElement.clientWidth - width - MARGIN),
    );
    const above = button.bottom + GAP + height > floor && button.top - GAP - height > 0;
    this.above.set(above);
    bubble.style.left = `${String(left)}px`;
    bubble.style.top = `${String(above ? button.top - GAP - height : button.bottom + GAP)}px`;
    bubble.style.setProperty('--tail', `${String(center - left)}px`);
  }
}
