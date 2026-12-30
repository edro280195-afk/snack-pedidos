import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { formatMoney, subtractMoney } from 'shared';
import { SupplyShelf } from '../api/types';
import { PurchaseDraft, PurchaseForm } from './purchase-form';

/** Dinero que salió de la caja y del que faltan cuentas. */
export interface OpenAccount {
  readonly movementId: string;
  readonly supplierId: string | null;
  readonly reason: string;
  readonly left: number;
  readonly isBought: boolean;
}

/** En qué terminó. */
export interface Settled {
  /** Vacío si solo fue un pago, o si no se compró nada. */
  readonly purchase: PurchaseDraft | null;
  /** Lo que regresa a la caja, en positivo, o lo que falta sacar de ella, en negativo. */
  readonly returned: number;
}

type Step = 'choose' | 'buy' | 'difference';

/**
 * Qué se compró con dinero que ya había salido. En la caja también se recibe lo que sobró; en Administración no, porque
 * ahí no se mueve dinero.
 */
@Component({
  selector: 'app-settle-form',
  imports: [PurchaseForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../ui/choices.css',
  styles: `
    .taken {
      margin-bottom: 18px;
      font-size: 19px;
    }

    h3 {
      margin-bottom: 6px;
      font-size: 24px;
    }

    .back {
      margin-top: 16px;
    }

    .above {
      margin-bottom: 18px;
    }
  `,
  template: `
    @switch (step()) {
      @case ('choose') {
        <p class="taken">
          Salieron <strong>{{ money(account().left) }}</strong>: {{ account().reason }}
        </p>
        <div class="choices">
          <button
            type="button"
            class="key"
            [disabled]="saving() || shelf() === null"
            (click)="step.set('buy')"
          >
            <strong>Anotar qué compraste</strong>
            {{ offline() ? 'Necesita internet' : 'Suma tus insumos y guarda el precio' }}
          </button>
          <button
            type="button"
            class="key"
            [disabled]="saving()"
            (click)="settled.emit({ purchase: null, returned: 0 })"
          >
            <strong>Solo fue un pago</strong> No llegó nada que contar
          </button>
          @if (atDrawer()) {
            <button
              type="button"
              class="key"
              [disabled]="saving()"
              (click)="settled.emit({ purchase: null, returned: account().left })"
            >
              <strong>No se compró nada</strong> Regresan {{ money(account().left) }} a la caja
            </button>
          }
        </div>
      }
      @case ('difference') {
        @if (left() > 0) {
          <h3>Sobraron {{ money(left()) }}</h3>
        } @else {
          <h3>Faltaron {{ money(-left()) }}</h3>
        }
        <p class="taken">{{ story() }}</p>
        <div class="choices">
          @if (atDrawer()) {
            <button type="button" class="key" [disabled]="saving()" (click)="finish(left())">
              @if (left() > 0) {
                <strong>Ya están en la caja</strong> Entran {{ money(left()) }}
              } @else {
                <strong>Salieron de la caja</strong> Salen otros {{ money(-left()) }}
              }
            </button>
          }
          <button type="button" class="key" [disabled]="saving()" (click)="finish(0)">
            @if (!atDrawer()) {
              <strong>Guardar</strong>
              {{
                left() > 0
                  ? 'Lo que sobró se recibe en Mostrador, Caja'
                  : 'Lo que faltó queda como pagado aparte'
              }}
            } @else if (left() > 0) {
              <strong>No regresan</strong> Queda escrito en la compra
            } @else {
              <strong>Se pagaron aparte</strong> Con otro dinero
            }
          </button>
        </div>
        @if (!account().isBought) {
          <button type="button" class="button back" [disabled]="saving()" (click)="step.set('buy')">
            Regresar
          </button>
        }
      }
    }
    <!-- Se esconde sin borrarse: al regresar, lo anotado sigue ahí. -->
    @if (shelf(); as content) {
      <div [hidden]="step() !== 'buy'">
        <!-- Arriba, porque abajo siempre está el total. -->
        @if (!buying()) {
          <button
            type="button"
            class="button above"
            [disabled]="saving()"
            (click)="step.set('choose')"
          >
            Regresar
          </button>
        }
        @if (content.supplies.length > 0) {
          <app-purchase-form
            [shelf]="content"
            [supplierId]="account().supplierId"
            [saving]="saving()"
            button="Compraste"
            (completed)="check($event)"
          />
        } @else {
          <p>Todavía no hay insumos. Se agregan en Administración.</p>
        }
      </div>
    }
  `,
})
export class SettleForm {
  readonly account = input.required<OpenAccount>();
  /** Vacío mientras carga, o si no hay internet. */
  readonly shelf = input.required<SupplyShelf | null>();
  readonly offline = input(false);
  /** Si aquí se recibe y se saca dinero. */
  readonly atDrawer = input.required<boolean>();
  /** Se acaba de sacar para esto: no hace falta preguntar si se va a anotar. */
  readonly buying = input(false);
  readonly saving = input(false);
  readonly settled = output<Settled>();

  protected readonly money = formatMoney;
  private readonly purchase = signal<PurchaseDraft | null>(null);
  protected readonly step = linkedSignal<Step>(() =>
    this.account().isBought ? 'difference' : this.buying() ? 'buy' : 'choose',
  );
  protected readonly left = computed(() =>
    subtractMoney(this.account().left, this.purchase()?.total ?? 0),
  );
  protected readonly story = computed(() => {
    const purchase = this.purchase();
    return purchase
      ? `Salieron ${formatMoney(this.account().left)} y compraste ${formatMoney(purchase.total)}.`
      : `${this.account().reason}. La compra ya está anotada.`;
  });

  protected check(purchase: PurchaseDraft): void {
    this.purchase.set(purchase);
    if (this.left() === 0) {
      this.finish(0);
    } else {
      this.step.set('difference');
    }
  }

  protected finish(returned: number): void {
    this.settled.emit({ purchase: this.purchase(), returned });
  }
}
