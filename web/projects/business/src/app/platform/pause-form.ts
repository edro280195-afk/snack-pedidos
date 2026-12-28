import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Action } from '../ui/action';
import { ProblemNote } from '../ui/problem-note';
import { ReasonPicker } from '../ui/reason-picker';

@Component({
  selector: 'app-pause-form',
  imports: [ProblemNote, ReasonPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin/admin-page.css',
  template: `
    <div class="stack">
      <p>No podrá abrir caja. Si hoy ya la abrió, termina su día normal.</p>
      <app-reason-picker question="¿Por qué?" [reasons]="reasons" [(reason)]="reason" />
      <app-problem-note [message]="action.problem()" />
      <button
        type="button"
        class="button danger"
        [disabled]="action.busy() || reason().trim() === ''"
        (click)="save()"
      >
        Poner en pausa
      </button>
    </div>
  `,
})
export class PauseForm {
  readonly businessId = input.required<string>();
  readonly saved = output();

  private readonly http = inject(HttpClient);
  protected readonly action = new Action();
  protected readonly reasons = ['No ha pagado', 'Lo pidió el dueño', 'Uso indebido'];
  protected readonly reason = signal('');

  protected async save(): Promise<void> {
    const saved = await this.action.run(async () => {
      await firstValueFrom(
        this.http.post(`/api/platform/businesses/${this.businessId()}/suspend`, {
          reason: this.reason(),
        }),
      );
    });
    if (saved) {
      this.saved.emit();
    }
  }
}
