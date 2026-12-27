import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { SupplyMeasure } from 'shared';
import { CountResult } from '../api/types';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { ProblemNote } from '../ui/problem-note';
import { formatQuantity } from './quantity';
import { QuantityPad } from './quantity-pad';
import { SuppliesApi } from './supplies-api';

export interface SupplyToCount extends SupplyMeasure {
  readonly id: string;
  readonly name: string;
}

/** El número que ve una persona reemplaza al que calculó la app. Si sigue siendo poco, ofrece comprarlo. */
@Component({
  selector: 'app-count-form',
  imports: [ProblemNote, QuantityPad],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }

    p {
      font-size: 20px;
      text-align: center;
    }

    .button {
      width: 100%;
      min-height: 64px;
    }
  `,
  template: `
    @if (result(); as counted) {
      <p>
        {{ counted.level === 'out' ? 'Ya no hay.' : 'Sigue siendo poco.' }} ¿Lo agregas a la lista
        de compras?
      </p>
      <app-problem-note [message]="action.problem()" />
      <button
        type="button"
        class="button button-primary"
        [disabled]="action.busy()"
        (click)="buy(counted)"
      >
        Agregar a la lista
      </button>
      <button type="button" class="button" [disabled]="action.busy()" (click)="finished.emit()">
        Ahora no
      </button>
    } @else {
      <p>¿Cuánto hay en este momento?</p>
      <app-quantity-pad label="Cuánto hay" [supply]="supply()" [(quantity)]="quantity" />
      <app-problem-note [message]="action.problem()" />
      <button
        type="button"
        class="button button-primary"
        [disabled]="action.busy() || quantity() === null"
        (click)="save()"
      >
        Guardar
      </button>
    }
  `,
})
export class CountForm {
  readonly supply = input.required<SupplyToCount>();
  readonly finished = output();

  private readonly api = inject(SuppliesApi);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly quantity = signal<number | null>(null);
  protected readonly result = signal<CountResult | null>(null);

  protected async save(): Promise<void> {
    const quantity = this.quantity();
    if (quantity === null) {
      return;
    }

    await this.action.run(async () => {
      const result = await this.api.count(this.supply().id, quantity);
      this.notices.show(`${this.supply().name}: ${formatQuantity(quantity, this.supply().unit)}`);
      if (result.level === null || result.onShoppingList) {
        this.finished.emit();
      } else {
        this.result.set(result);
      }
    });
  }

  protected async buy({ alertId }: CountResult): Promise<void> {
    const saved =
      alertId !== null && (await this.action.run(() => this.api.answer(alertId, 'buy')));
    if (saved) {
      this.notices.show('Está en la lista de compras');
      this.finished.emit();
    }
  }
}
