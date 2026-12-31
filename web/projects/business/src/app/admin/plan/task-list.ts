import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon, IconName } from 'shared';

export interface Task {
  readonly name: string;
  /** Qué falta, dicho en una línea. */
  readonly how: string;
  readonly done: boolean;
  readonly icon: IconName;
  /** A dónde ir para resolverlo. Nulo si toca en otro equipo o todavía no toca. */
  readonly path: string | null;
}

/** Lo que falta por hacer: cada cosa lleva a donde se resuelve, y lo que ya está queda marcado. */
@Component({
  selector: 'app-task-list',
  imports: [Icon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  styles: `
    a.row {
      color: inherit;
      text-decoration: none;
    }

    .row.done {
      min-height: 64px;
      background: var(--limon);
      box-shadow: none;
    }

    .row.done strong {
      font-size: 18px;
    }
  `,
  template: `
    <ul class="list">
      @for (task of tasks(); track task.name) {
        <li>
          @if (task.done) {
            <span class="row done">
              <al-icon name="check" [size]="28" />
              <span class="main"
                ><strong>{{ task.name }}</strong></span
              >
            </span>
          } @else if (task.path; as path) {
            <a class="row key" [routerLink]="path">
              <al-icon [name]="task.icon" [size]="28" />
              <span class="main">
                <strong>{{ task.name }}</strong>
                <span class="soft">{{ task.how }}</span>
              </span>
              <al-icon name="next" [size]="20" />
            </a>
          } @else {
            <span class="row">
              <al-icon [name]="task.icon" [size]="28" />
              <span class="main">
                <strong>{{ task.name }}</strong>
                <span class="soft">{{ task.how }}</span>
              </span>
            </span>
          }
        </li>
      }
    </ul>
  `,
})
export class TaskList {
  readonly tasks = input.required<readonly Task[]>();
}
