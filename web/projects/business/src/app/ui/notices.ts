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
    /* Sobre la barra de arriba: abajo están los productos y el cobro. Lo que tapa se puede tocar, menos "Deshacer". */
    div {
      position: fixed;
      inset: calc(8px + env(safe-area-inset-top)) 16px auto auto;
      z-index: 10;
      display: flex;
      align-items: center;
      gap: 10px;
      width: max-content;
      max-width: calc(100vw - 32px);
      min-height: 56px;
      margin: 0;
      padding: 8px 22px;
      border: 0;
      border-radius: var(--radius-m);
      background: var(--limon);
      color: inherit;
      box-shadow: 0 8px 24px var(--sombra);
      font-weight: 800;
      pointer-events: none;
    }

    .warning {
      background: var(--elote);
    }

    .undoable {
      padding-right: 8px;
      padding-bottom: 12px;
    }

    button {
      min-height: 48px;
      margin-left: 8px;
      pointer-events: auto;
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
        {{ notice.message }}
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
