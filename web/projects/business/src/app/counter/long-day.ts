import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ShopStore } from '../shop/shop-store';
import { Sheet } from '../ui/sheet';

const LONG_DAY_MS = 20 * 60 * 60_000;
const KEY = 'antojo:dia-largo';

/** Si el día lleva más de 20 horas abierto lo pregunta una sola vez. Nunca corta solo. */
@Component({
  selector: 'app-long-day',
  imports: [RouterLink, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-top: 24px;
    }

    .actions .button {
      flex: 1 1 180px;
      min-height: 68px;
    }
  `,
  template: `
    @if (asks()) {
      <app-sheet heading="¿Sigue siendo el mismo día?" (closed)="keep()">
        <p>La caja lleva más de 20 horas abierta.</p>
        <div class="actions">
          <a class="button" routerLink="/mostrador/corte" (click)="keep()">Hacer corte</a>
          <button type="button" class="button button-primary" (click)="keep()">Sí, seguir</button>
        </div>
      </app-sheet>
    }
  `,
})
export class LongDay {
  private readonly shop = inject(ShopStore);
  private readonly day = computed(() => this.shop.state()?.day ?? null);
  private readonly answered = linkedSignal({
    source: () => this.day()?.id,
    computation: (id) => id !== undefined && localStorage.getItem(KEY) === id,
  });

  protected readonly asks = computed(() => {
    const day = this.day();
    return (
      day !== null && !this.answered() && this.shop.time() - Date.parse(day.openedAt) > LONG_DAY_MS
    );
  });

  protected keep(): void {
    localStorage.setItem(KEY, this.day()?.id ?? '');
    this.answered.set(true);
  }
}
