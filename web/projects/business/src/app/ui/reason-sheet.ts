import { Sheet } from 'shared';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { ProblemNote } from './problem-note';
import { ReasonPicker } from './reason-picker';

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
  `,
  template: `
    <al-sheet [heading]="heading()" (closed)="close()">
      <div class="body">
        <ng-content />
        <app-reason-picker [question]="question()" [reasons]="reasons()" [(reason)]="reason" />
        <!-- Lo que se puede marcar además del motivo. -->
        <ng-content select="label" />
        <app-problem-note [message]="problem()" />
      </div>
      <div class="sheet-foot">
        <button
          type="button"
          class="button button-strong"
          [class.button-danger]="danger()"
          [disabled]="busy() || reason().trim() === ''"
          (click)="confirmed.emit(reason().trim())"
        >
          {{ action() }}
        </button>
      </div>
    </al-sheet>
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
