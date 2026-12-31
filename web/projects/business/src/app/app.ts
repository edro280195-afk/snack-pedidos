import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Brand, Icon } from 'shared';
import { PickupAlert } from './counter/pickups/pickup-alert';
import { Session } from './session/session';
import { NoticeBar } from './ui/notices';
import { ScreenLoader } from './ui/screen-loader';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Brand, Icon, NoticeBar, PickupAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
    }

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
      background: var(--fondo-agua);
      text-align: center;
    }

    h1 {
      font-size: 40px;
    }
  `,
  template: `
    <router-outlet />
    @defer (when isCounter()) {
      @if (isCounter()) {
        <app-pickup-alert />
      }
    }
    <app-notice-bar />
    @if (screens.blank()) {
      <div class="cover" role="alert">
        <al-icon name="wifi" [size]="56" />
        <h1>No se pudo abrir</h1>
        <p>Revisa tu internet.</p>
        <button type="button" class="button button-primary" (click)="screens.retry()">
          Reintentar
        </button>
      </div>
    }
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
      @default {
        @if (screens.opening()) {
          <div class="cover" role="status"><al-brand /> Cargando…</div>
        }
      }
    }
  `,
})
export class App {
  protected readonly session = inject(Session);
  protected readonly screens = inject(ScreenLoader);

  /** Solo a la tableta de Mostrador le llega lo que se ordena desde la app. */
  protected readonly isCounter = computed(() => this.session.device()?.role === 'counter');
}
