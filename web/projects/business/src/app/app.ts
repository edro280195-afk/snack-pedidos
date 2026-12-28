import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Brand, Icon } from 'shared';
import { Session } from './session/session';
import { NoticeBar } from './ui/notices';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Brand, Icon, NoticeBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .cover {
      position: fixed;
      inset: 0;
      z-index: 20;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 20px;
      padding: 24px;
      background: var(--agua);
      text-align: center;
    }

    h1 {
      font-size: 40px;
    }
  `,
  template: `
    <router-outlet />
    <app-notice-bar />
    @switch (session.state()) {
      @case ('loading') {
        <div class="cover" role="status"><al-brand /> Conectando…</div>
      }
      @case ('offline') {
        <div class="cover" role="alert">
          <al-icon name="wifi" [size]="56" />
          <h1>Sin conexión</h1>
          <p>Revisa tu internet. Seguimos intentando.</p>
          <button type="button" class="button button-primary" (click)="session.load()">
            Reintentar
          </button>
        </div>
      }
    }
  `,
})
export class App {
  protected readonly session = inject(Session);
}
