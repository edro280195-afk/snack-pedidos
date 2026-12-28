import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { isValidAmount } from 'shared';
import { readPrice } from '../admin/menu/read-price';
import { addMonths, todayIn } from '../schedules/dates';
import { Action } from '../ui/action';
import { ProblemNote } from '../ui/problem-note';
import { BusinessSummary } from './platform-types';

/** Anota un pago que ya se recibió. Aquí no se cobra nada. */
@Component({
  selector: 'app-payment-form',
  imports: [FormsModule, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin/admin-page.css',
  styles: `
    fieldset {
      grid-template-columns: repeat(3, 1fr);
    }

    .option {
      padding-inline: 8px;
      text-align: center;
    }
  `,
  template: `
    <form (ngSubmit)="save()">
      <fieldset>
        <legend>¿Cuánto pagó?</legend>
        @for (choice of choices; track choice.months) {
          <label class="option key">
            <input type="radio" name="months" [value]="choice.months" [(ngModel)]="months" />
            <strong>{{ choice.name }}</strong>
          </label>
        }
      </fieldset>
      <label class="field">
        Cantidad
        <input
          class="input"
          name="amount"
          inputmode="decimal"
          autocomplete="off"
          maxlength="10"
          [(ngModel)]="amount"
        />
      </label>
      <label class="field">
        Cubre hasta
        <small>Ese día todavía puede vender.</small>
        <input
          class="input"
          name="until"
          type="date"
          required
          [min]="today()"
          [(ngModel)]="until"
        />
      </label>
      <app-problem-note [message]="action.problem()" />
      <div class="sheet-foot">
        <button
          type="submit"
          class="button button-primary"
          [disabled]="action.busy() || !isValid()"
        >
          Registrar pago
        </button>
      </div>
    </form>
  `,
})
export class PaymentForm {
  readonly business = input.required<BusinessSummary>();
  readonly monthlyPrice = input.required<number>();
  readonly saved = output();

  private readonly http = inject(HttpClient);
  protected readonly action = new Action();
  protected readonly choices = [
    { months: 1, name: '1 mes' },
    { months: 3, name: '3 meses' },
    { months: 12, name: '1 año' },
  ];
  protected readonly months = signal(1);
  protected readonly today = computed(() => todayIn(this.business().timezone, new Date()));
  protected readonly amount = linkedSignal(() => (this.monthlyPrice() * this.months()).toString());

  /** Se cuenta desde lo que ya tenía cubierto, para no quitarle días. En pausa, desde hoy. */
  protected readonly until = linkedSignal(() => {
    const { plan, lastDay } = this.business();
    return addMonths(
      plan === 'suspended' ? this.today() : (lastDay ?? this.today()),
      this.months(),
    );
  });
  protected readonly isValid = computed(
    () => this.until() >= this.today() && isValidAmount(readPrice(this.amount())),
  );

  protected async save(): Promise<void> {
    const saved = await this.action.run(async () => {
      await firstValueFrom(
        this.http.post(`/api/platform/businesses/${this.business().id}/payments`, {
          until: this.until(),
          amount: readPrice(this.amount()),
        }),
      );
    });
    if (saved) {
      this.saved.emit();
    }
  }
}
