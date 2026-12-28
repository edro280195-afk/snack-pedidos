import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { Brand, Icon } from 'shared';
import { Action } from '../ui/action';
import { HeaderActions } from '../ui/header-action';
import { ProblemNote } from '../ui/problem-note';
import { PLATFORM_SIGN_IN, PlatformSession } from './platform-session';

@Component({
  selector: 'app-platform-layout',
  imports: [Brand, Icon, ProblemNote, RouterLink, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './platform-layout.css',
  providers: [HeaderActions],
  template: `
    <header>
      <a routerLink="/plataforma" aria-label="Todos los negocios"><al-brand /></a>
      <span class="who">Plataforma · {{ session.me()?.username }}</span>
      <a class="button" routerLink="/plataforma/contrasena">
        <al-icon name="key" [size]="22" /> Contraseña
      </a>
      <button type="button" class="button" [disabled]="action.busy()" (click)="leave()">
        <al-icon name="exit" [size]="22" /> Salir
      </button>
    </header>
    <main>
      <app-problem-note [message]="action.problem()" />
      <router-outlet />
    </main>
  `,
})
export class PlatformLayout {
  private readonly router = inject(Router);
  protected readonly session = inject(PlatformSession);
  protected readonly action = new Action();

  protected async leave(): Promise<void> {
    await this.action.run(async () => {
      await this.session.signOut();
      await this.router.navigateByUrl(PLATFORM_SIGN_IN);
    });
  }
}
