import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injectable,
  signal,
  viewChild,
} from '@angular/core';
import { Icon } from 'shared';

const VISIBLE_MS = 4_000;

/** Con "Deshacer" dura más, para que dé tiempo de leerlo y tocarlo. */
const UNDO_VISIBLE_MS = 8_000;

interface Notice {
  readonly message: string;
  readonly kind: 'done' | 'warning';
  readonly undo: (() => void) | null;
}

/** Avisos cortos de que algo ya quedó. */
@Injectable({ providedIn: 'root' })
export class Notices {
  private readonly current = signal<Notice | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;

  readonly notice = this.current.asReadonly();

  show(message: string): void {
    this.display({ message, kind: 'done', undo: null }, VISIBLE_MS);
  }

  /** Lo que se puede regresar con un toque. */
  showUndoable(message: string, undo: () => void): void {
    this.display({ message, kind: 'done', undo }, UNDO_VISIBLE_MS);
  }

  warn(message: string): void {
    this.display({ message, kind: 'warning', undo: null }, UNDO_VISIBLE_MS);
  }

  hide(): void {
    clearTimeout(this.timer);
    this.current.set(null);
  }

  private display(notice: Notice, duration: number): void {
    clearTimeout(this.timer);
    this.current.set(notice);
    this.timer = setTimeout(() => {
      this.current.set(null);
    }, duration);
  }
}

@Component({
  selector: 'app-notice-bar',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status' },
  styles: `
    /* Lo que tapa se puede tocar, menos "Deshacer". */
    div {
      position: fixed;
      inset: calc(8px + env(safe-area-inset-top)) 16px auto auto;
      z-index: 10;
      display: flex;
      align-items: center;
      gap: 10px;
      box-sizing: border-box;
      width: max-content;
      max-width: calc(100vw - 32px);
      min-height: 56px;
      margin: 0;
      padding: 8px 18px;
      border: 0;
      border-radius: var(--radius-m);
      background: var(--limon);
      color: inherit;
      box-shadow: 0 8px 24px var(--sombra);
      font-weight: 800;
      line-height: 1.2;
      pointer-events: none;
    }

    /*
     * Cada barra de arriba aparta un hueco sin botones, "--notice-place": ahí cabe sin tapar ninguno. Donde no hay hueco,
     * se queda arriba a la derecha. Un mensaje largo no cabe en un hueco chico: crece hacia la izquierda y, si ahí se
     * saldría de la pantalla, hacia la derecha. Tapa botones un momento, pero se pueden tocar.
     */
    @supports (anchor-name: --notice-place) {
      div {
        --room: anchor-size(width, calc(100vw - 32px));

        position-anchor: --notice-place;
        position-visibility: always;
        top: calc(anchor(top, 13px) - 5px);
        right: anchor(right, 16px);
        left: 16px;
        min-width: min(anchor-size(width, 0px), 640px);
        max-width: max(var(--room), min(560px, 100vw - 104px));
        justify-self: end;
        position-try-fallbacks: --grow-right;
      }

      /* "Deshacer" sí tapa lo que tenga debajo: nunca se sale del hueco. */
      .undoable {
        left: anchor(left, 16px);
        justify-self: auto;
        margin-left: auto;
        position-try-fallbacks: none;
        max-width: max(var(--room), 176px);
      }
    }

    @position-try --grow-right {
      right: 16px;
      left: anchor(left, 16px);
      justify-self: start;
    }

    .warning {
      background: var(--elote);
    }

    .undoable {
      padding: 4px 6px 8px 14px;
    }

    span {
      display: -webkit-box;
      flex: 1;
      min-width: 0;
      overflow: hidden;
      overflow-wrap: anywhere;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
    }

    button {
      flex: none;
      min-height: 48px;
      padding: 0 16px;
      pointer-events: auto;
    }

    al-icon {
      flex: none;
    }

    /* Donde el hueco es chico, primero lo que se lee. */
    @media (max-width: 1279px) {
      .undoable {
        gap: 8px;
        padding-left: 12px;
      }

      .undoable al-icon {
        display: none;
      }

      button {
        padding: 0 12px;
      }
    }

    @media (max-width: 599px) {
      /* En celular ningún hueco alcanza para un mensaje largo. */
      div:not(.undoable) {
        right: 16px;
        max-width: calc(100vw - 32px);
      }

      .undoable {
        padding-left: 10px;
        font-size: 16px;
      }
    }

    @media (max-width: 359px) {
      .undoable,
      .undoable button {
        font-size: 14px;
      }

      button {
        padding: 0 8px;
      }
    }
  `,
  template: `
    @if (notices.notice(); as notice) {
      <div
        #bar
        popover="manual"
        [class.warning]="notice.kind === 'warning'"
        [class.undoable]="notice.undo !== null"
      >
        <al-icon [name]="notice.kind === 'warning' ? 'warning' : 'check'" [size]="22" />
        <span>{{ notice.message }}</span>
        @if (notice.undo; as undo) {
          <button type="button" class="button" (click)="revert(undo)">
            <al-icon name="undo" [size]="20" /> Deshacer
          </button>
        }
      </div>
    }
  `,
})
export class NoticeBar {
  protected readonly notices = inject(Notices);
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');

  constructor() {
    // Una hoja abierta tapa todo lo que no esté en la capa de encima, aunque tenga z-index.
    afterRenderEffect(() => {
      const bar = this.bar()?.nativeElement;
      if (this.notices.notice() && bar && 'togglePopover' in bar) {
        bar.togglePopover(false);
        bar.togglePopover(true);
      }
    });
  }

  protected revert(undo: () => void): void {
    this.notices.hide();
    undo();
  }
}
