import { ChangeDetectionStrategy, Component, inject, Injectable, signal } from '@angular/core';
import { Icon } from 'shared';

const VISIBLE_MS = 4000;

/** Avisos cortos de que algo ya quedó. */
@Injectable({ providedIn: 'root' })
export class Notices {
  private readonly current = signal<string | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;

  readonly message = this.current.asReadonly();

  show(message: string): void {
    clearTimeout(this.timer);
    this.current.set(message);
    this.timer = setTimeout(() => {
      this.current.set(null);
    }, VISIBLE_MS);
  }
}

@Component({
  selector: 'app-notice-bar',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status' },
  styles: `
    p {
      position: fixed;
      left: 50%;
      bottom: calc(96px + env(safe-area-inset-bottom));
      z-index: 10;
      display: flex;
      align-items: center;
      gap: 10px;
      width: max-content;
      max-width: calc(100vw - 32px);
      padding: 14px 22px;
      border-radius: var(--radius-m);
      background: var(--limon);
      font-weight: 800;
      transform: translateX(-50%);
    }

    /* En celular, arriba del menú y del botón principal. */
    @media (max-width: 899px) {
      p {
        bottom: calc(176px + env(safe-area-inset-bottom));
      }
    }
  `,
  template: `
    @if (notices.message(); as message) {
      <p><al-icon name="check" [size]="22" /> {{ message }}</p>
    }
  `,
})
export class NoticeBar {
  protected readonly notices = inject(Notices);
}
