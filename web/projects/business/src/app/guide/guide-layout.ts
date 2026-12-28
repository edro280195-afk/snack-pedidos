import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Icon } from 'shared';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { ProblemNote } from '../ui/problem-note';
import { GuideProgress } from './guide-progress';
import { GUIDE_DONE, GUIDE_STEPS, guidePath } from './guide-steps';

/** Un paso a la vez, siempre con Atrás, Siguiente y una salida. */
@Component({
  selector: 'app-guide-layout',
  imports: [Icon, ProblemNote, RouterLink, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './guide-layout.css',
  template: `
    <header>
      <p>Paso {{ step() }} de {{ steps.length }}</p>
      <span class="track" aria-hidden="true">
        @for (entry of steps; track entry.path) {
          <span [class.done]="$index < step()"></span>
        }
      </span>
      <a class="button" routerLink="/">Seguir después</a>
    </header>
    <main>
      <h1>{{ current().title }}</h1>
      <p class="hint">{{ current().hint }}</p>
      <router-outlet />
    </main>
    <footer>
      <app-problem-note [message]="action.problem()" />
      @if (step() > 1) {
        <a class="button" [routerLink]="path(step() - 1)">
          <al-icon name="back" [size]="20" /> Atrás
        </a>
      }
      @if (step() < steps.length) {
        <a class="button button-primary" [routerLink]="path(step() + 1)">
          Siguiente <al-icon name="next" [size]="20" />
        </a>
      } @else {
        <button
          type="button"
          class="button button-primary"
          [disabled]="action.busy()"
          (click)="finish()"
        >
          <al-icon name="check" [size]="22" /> Terminar
        </button>
      }
    </footer>
  `,
})
export class GuideLayout {
  private readonly router = inject(Router);
  private readonly progress = inject(GuideProgress);
  private readonly notices = inject(Notices);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly action = new Action();
  protected readonly steps = GUIDE_STEPS;
  protected readonly path = guidePath;
  protected readonly step = computed(
    () =>
      Math.max(
        0,
        GUIDE_STEPS.findIndex(({ path }) => this.url().startsWith(`/empezar/${path}`)),
      ) + 1,
  );
  protected readonly current = computed(() => GUIDE_STEPS[this.step() - 1]);

  constructor() {
    effect(() => {
      // Cada paso se lee desde arriba, aunque el anterior se haya terminado abajo.
      this.step();
      document.documentElement.scrollTop = 0;
    });
    effect(() => {
      // Si no se pudo guardar, el siguiente paso lo vuelve a intentar.
      this.progress.reach(this.step()).catch(() => undefined);
    });
  }

  protected async finish(): Promise<void> {
    const saved = await this.action.run(() => this.progress.reach(GUIDE_DONE));
    if (saved) {
      await this.router.navigateByUrl('/');
      this.notices.show('Todo listo para practicar');
    }
  }
}
