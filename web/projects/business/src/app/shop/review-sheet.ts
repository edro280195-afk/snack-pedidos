import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { Action } from '../ui/action';
import { ProblemNote } from '../ui/problem-note';
import { Sheet } from '../ui/sheet';
import { groupForReview, ReviewGroup } from './review-list';
import { ShopStore } from './shop-store';

/** Lo que se hizo sin internet y ya no se pudo guardar. Nada se pierde sin que alguien lo decida. */
@Component({
  selector: 'app-review-sheet',
  imports: [ProblemNote, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    ul {
      display: grid;
      gap: 16px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: grid;
      gap: 12px;
      padding: 18px;
      border-radius: var(--radius-m);
      background: var(--agua-suave);
      overflow-wrap: anywhere;
    }

    h3 {
      font-size: 24px;
    }

    .reason {
      padding: 10px 14px;
      border-radius: var(--radius-s);
      background: var(--elote);
      font-weight: 700;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }

    .actions .button {
      flex: 1 1 180px;
      min-height: 64px;
      background: var(--blanco);
    }

    .actions .danger {
      background: var(--rojo);
      color: var(--blanco);
    }

    .actions .button-primary {
      background: var(--naranja);
    }

    .empty {
      font-size: 20px;
    }
  `,
  template: `
    <app-sheet heading="Por revisar" (closed)="closed.emit()">
      <ul>
        @for (group of groups(); track group.id) {
          <li>
            <h3>{{ group.title }}</h3>
            <div>
              @for (line of group.lines; track $index) {
                <p>{{ line }}</p>
              }
            </div>
            @for (reason of group.reasons; track reason) {
              <p class="reason">{{ reason }}</p>
            }
            @if (discarding() === group.id) {
              <p>
                <strong>¿Seguro?</strong>
                {{ group.hasMoney ? 'Este dinero no saldrá en el corte.' : 'No se guardará.' }}
              </p>
              <div class="actions">
                <button type="button" class="button" (click)="discarding.set(null)">No</button>
                <button type="button" class="button danger" (click)="discard(group)">
                  Sí, descartar
                </button>
              </div>
            } @else {
              <div class="actions">
                <button
                  type="button"
                  class="button"
                  [disabled]="action.busy()"
                  (click)="discarding.set(group.id)"
                >
                  Descartar
                </button>
                <button
                  type="button"
                  class="button button-primary"
                  [disabled]="action.busy()"
                  (click)="resend(group)"
                >
                  Volver a enviar
                </button>
              </div>
            }
            @if (tried() === group.id) {
              <app-problem-note [message]="action.problem()" />
            }
          </li>
        } @empty {
          <li class="empty">Ya no hay nada por revisar.</li>
        }
      </ul>
    </app-sheet>
  `,
})
export class ReviewSheet {
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly discarding = signal<string | null>(null);
  protected readonly tried = signal<string | null>(null);
  protected readonly groups = computed(() =>
    groupForReview(this.shop.refused(), this.shop.state()),
  );

  protected async resend(group: ReviewGroup): Promise<void> {
    this.tried.set(group.id);
    await this.action.run(() => this.shop.resend(group.entries));
  }

  protected async discard(group: ReviewGroup): Promise<void> {
    this.tried.set(group.id);
    await this.action.run(() => this.shop.dismiss(group.entries));
    this.discarding.set(null);
  }
}
