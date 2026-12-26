import { ChangeDetectionStrategy, Component, inject, Injectable, signal } from '@angular/core';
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
    div {
      position: fixed;
      left: 50%;
      bottom: calc(96px + env(safe-area-inset-bottom));
      z-index: 10;
      display: flex;
      align-items: center;
      gap: 10px;
      width: max-content;
      max-width: calc(100vw - 32px);
      min-height: 56px;
      padding: 8px 22px;
      border-radius: var(--radius-m);
      background: var(--limon);
      box-shadow: 0 8px 24px var(--sombra);
      font-weight: 800;
      transform: translateX(-50%);
    }

    .warning {
      background: var(--elote);
    }

    .undoable {
      padding-right: 8px;
    }

    button {
      min-height: 48px;
      margin-left: 8px;
      background: var(--blanco);
    }

    /* En celular, arriba del menú y del botón principal. */
    @media (max-width: 899px) {
      div {
        bottom: calc(176px + env(safe-area-inset-bottom));
      }
    }
  `,
  template: `
    @if (notices.notice(); as notice) {
      <div [class.warning]="notice.kind === 'warning'" [class.undoable]="notice.undo !== null">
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

  protected revert(undo: () => void): void {
    this.notices.hide();
    undo();
  }
}
