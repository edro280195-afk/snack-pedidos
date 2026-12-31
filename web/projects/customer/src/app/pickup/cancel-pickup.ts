import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { OrderApi, OrderLink, problemCode, problemText } from '../order/order-api';

/** Para arrepentirse antes de que la tienda conteste. Se confirma: un toque sin querer no lo quita. */
@Component({
  selector: 'app-cancel-pickup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      gap: 12px;
      text-align: center;
    }

    p {
      font-size: 18px;
      font-weight: 700;
    }

    div {
      display: flex;
      gap: 12px;
    }

    .button {
      flex: 1;
    }
  `,
  template: `
    @if (asks()) {
      <p>¿Cancelar tu pedido?</p>
      <div>
        <button type="button" class="button" [disabled]="busy()" (click)="asks.set(false)">
          No, seguir
        </button>
        <button type="button" class="button button-danger" [disabled]="busy()" (click)="cancel()">
          Sí, cancelar
        </button>
      </div>
    } @else {
      <button type="button" class="button" (click)="asks.set(true)">Cancelar pedido</button>
    }
    @if (problem(); as text) {
      <p role="alert">{{ text }}</p>
    }
  `,
})
export class CancelPickup {
  readonly link = input.required<OrderLink>();

  /** Se canceló, o la tienda contestó antes: hay que ver en qué quedó. */
  readonly answered = output();

  private readonly api = inject(OrderApi);
  protected readonly asks = signal(false);
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);

  protected async cancel(): Promise<void> {
    this.busy.set(true);
    this.problem.set(null);
    try {
      await this.api.cancelPickup(this.link());
      this.answered.emit();
    } catch (error) {
      if (problemCode(error) === null) {
        this.problem.set(problemText(error));
      } else {
        this.answered.emit();
      }
    } finally {
      this.busy.set(false);
      this.asks.set(false);
    }
  }
}
