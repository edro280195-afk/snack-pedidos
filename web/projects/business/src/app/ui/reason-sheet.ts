import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { ProblemNote } from './problem-note';
import { ReasonPicker } from './reason-picker';
import { Sheet } from './sheet';

/** Pide el motivo antes de hacer algo que hay que explicar. */
@Component({
  selector: 'app-reason-sheet',
  imports: [ProblemNote, ReasonPicker, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .body {
      display: grid;
      gap: 20px;
    }

    .confirm {
      min-height: 68px;
      background: var(--tinta);
      color: var(--blanco);
      font-size: 20px;
    }

    .danger {
      background: var(--rojo);
    }
  `,
  template: `
    <app-sheet [heading]="heading()" (closed)="close()">
      <div class="body">
        <ng-content />
        <app-reason-picker [question]="question()" [reasons]="reasons()" [(reason)]="reason" />
        <app-problem-note [message]="problem()" />
        <button
          type="button"
          class="button confirm"
          [class.danger]="danger()"
          [disabled]="busy() || reason().trim() === ''"
          (click)="confirmed.emit(reason().trim())"
        >
          {{ action() }}
        </button>
      </div>
    </app-sheet>
  `,
})
export class ReasonSheet {
  readonly heading = input.required<string>();
  readonly question = input.required<string>();
  readonly reasons = input.required<readonly string[]>();
  readonly action = input.required<string>();
  readonly danger = input(false);
  readonly busy = input(false);
  readonly problem = input<string | null>(null);

  readonly confirmed = output<string>();
  readonly closed = output();

  protected readonly reason = signal('');

  protected close(): void {
    if (!this.busy()) {
      this.closed.emit();
    }
  }
}
