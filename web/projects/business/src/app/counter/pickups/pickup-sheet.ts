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
import {
  describeOptions,
  formatMoney,
  formatTime,
  nextFolio,
  orderNumber,
  Pickup,
  Sheet,
} from 'shared';
import { ItemPhoto } from '../../shop/item-photo';
import { PICKUP_REASONS } from '../../shop/reasons';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { NumberPad } from '../../ui/number-pad';
import { ProblemNote } from '../../ui/problem-note';
import { ReasonSheet } from '../../ui/reason-sheet';
import { CustomerPhone } from './customer-phone';
import { PickupPace } from './pickup-pace';

const CHOICES = [10, 15, 20, 30, 45];
const SHORTEST = 5;
const LONGEST = 120;

/** Lo que alguien ordenó desde la app: se acepta diciendo en cuánto queda, o se dice por qué no se puede. */
@Component({
  selector: 'app-pickup-sheet',
  imports: [CustomerPhone, ItemPhoto, NumberPad, ProblemNote, ReasonSheet, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './pickup-sheet.css',
  template: `
    @if (refusing()) {
      <app-reason-sheet
        [heading]="'No aceptar el pedido de ' + name()"
        question="¿Qué le decimos al cliente?"
        [reasons]="reasons"
        action="Avisar que no se puede"
        [busy]="action.busy()"
        [problem]="problem()"
        (confirmed)="refuse($event)"
        (closed)="refusing.set(false)"
      >
        <label class="check key">
          <input type="checkbox" [checked]="blocks()" (change)="blocks.set(!blocks())" />
          Era broma: ya no recibirle pedidos
        </label>
      </app-reason-sheet>
    } @else {
      <al-sheet [wide]="true" [heading]="'Pedido de ' + name()" (closed)="close()">
        @if (pickup().phone; as phone) {
          <div class="contact" [class.known]="pickup().collected > 0">
            <app-customer-phone [phone]="phone" />
            <p>{{ advice() }}</p>
          </div>
        }
        <div class="body">
          <section aria-label="Lo que pidió">
            <ul>
              @for (item of pickup().items; track item.id) {
                <li>
                  <app-item-photo [item]="item" />
                  <span class="text">
                    <strong>{{ item.productName }}</strong>
                    @if (item.options.length > 0) {
                      <small>{{ describe(item.options) }}</small>
                    }
                  </span>
                  <b>{{ money(item.unitPrice) }}</b>
                </li>
              }
            </ul>
            <p class="total">
              <span>Paga al recoger</span> <strong>{{ money(pickup().total) }}</strong>
            </p>
          </section>
          <section>
            <h3 id="pickup-minutes">¿En cuánto queda?</h3>
            <div class="minutes" role="group" aria-labelledby="pickup-minutes">
              @for (choice of choices; track choice) {
                <button
                  type="button"
                  class="key"
                  [attr.aria-pressed]="!typing() && minutes() === choice"
                  (click)="choose(choice)"
                >
                  <strong>{{ choice }}</strong> min
                </button>
              }
              <button type="button" class="key" [attr.aria-pressed]="typing()" (click)="type()">
                Otro
              </button>
            </div>
            @if (typing()) {
              <app-number-pad label="Minutos" [whole]="true" [(amount)]="minutes" />
              @if (minutes() !== null && !isValid()) {
                <p class="soft">De {{ shortest }} a {{ longest }} minutos.</p>
              }
            }
          </section>
        </div>
        @if (canAnswer()) {
          <p class="soft left">Si nadie contesta, se cancela solo en {{ timeLeft() }}.</p>
        }
        <app-problem-note [message]="problem()" />
        <div class="sheet-foot">
          <button
            type="button"
            class="button"
            [disabled]="action.busy() || !canAnswer()"
            (click)="refusing.set(true)"
          >
            No se puede
          </button>
          <button
            type="button"
            class="button button-primary"
            [disabled]="action.busy() || !canAnswer() || !isValid()"
            (click)="accept()"
          >
            {{ isValid() ? 'Aceptar, listo a las ' + readyAt() : 'Aceptar' }}
          </button>
        </div>
      </al-sheet>
    }
  `,
})
export class PickupSheet {
  readonly pickup = input.required<Pickup>();
  /** Deja de esperar si lo contestó otra pantalla, si el cliente lo canceló o si se acabó el tiempo. */
  readonly waiting = input.required<boolean>();
  readonly timeLeft = input.required<string>();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  private readonly pace = inject(PickupPace);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly choices = CHOICES;
  protected readonly shortest = SHORTEST;
  protected readonly longest = LONGEST;
  protected readonly reasons = PICKUP_REASONS;
  protected readonly describe = describeOptions;
  protected readonly money = formatMoney;

  protected readonly refusing = signal(false);

  /** Lo decide quien contesta: no levantar el teléfono no siempre es una broma. */
  protected readonly blocks = signal(false);
  protected readonly minutes = linkedSignal<number | null>(() => this.pace.minutes());
  protected readonly typing = signal(!CHOICES.includes(this.pace.minutes()));
  protected readonly name = computed(() => this.pickup().customerName ?? 'alguien');

  /** Llamar es un consejo, no un candado: a quien ya ha venido no hace falta. */
  protected readonly advice = computed(() => {
    const { collected } = this.pickup();
    if (collected === 0) {
      return 'Es la primera vez que te pide. Llámale para confirmar antes de aceptarlo.';
    }

    return collected === 1
      ? 'Ya te ha recogido un pedido.'
      : `Ya te ha recogido ${String(collected)} pedidos.`;
  });

  protected readonly isValid = computed(() => {
    const minutes = this.minutes();
    return minutes !== null && minutes >= SHORTEST && minutes <= LONGEST;
  });

  /** La API tiene que confirmarlo en el momento: el cliente está esperando la respuesta. */
  protected readonly canAnswer = computed(() => this.waiting() && this.shop.online());
  protected readonly problem = computed(() => {
    if (this.action.busy()) {
      return null;
    }

    if (this.action.problem() !== null) {
      return this.action.problem();
    }

    if (!this.waiting()) {
      return 'Ya no espera respuesta: lo contestaron en otra pantalla, lo canceló el cliente o se acabó el tiempo.';
    }

    return this.shop.online() ? null : 'Sin internet no se puede contestar.';
  });
  protected readonly readyAt = computed(() =>
    formatTime(
      new Date(this.shop.time() + (this.minutes() ?? 0) * 60_000).toISOString(),
      this.shop.state()?.business.timezone ?? 'UTC',
    ),
  );

  protected choose(minutes: number): void {
    this.typing.set(false);
    this.minutes.set(minutes);
  }

  protected type(): void {
    if (!this.typing()) {
      this.typing.set(true);
      this.minutes.set(null);
    }
  }

  protected close(): void {
    if (!this.action.busy()) {
      this.closed.emit();
    }
  }

  protected async accept(): Promise<void> {
    const minutes = this.minutes();
    if (minutes === null) {
      return;
    }

    const state = this.shop.state();
    const folio = nextFolio(state?.day?.id ?? '', state?.orders ?? []);
    let number = '';
    const accepted = await this.action.run(async () => {
      const results = await this.shop.send({
        type: 'pickup.accept',
        payload: { orderId: this.pickup().id, folio, minutes },
      });
      number = orderNumber({ folio: results.at(0)?.folio ?? folio, folioLetter: null });
    });
    if (accepted) {
      this.pace.remember(minutes);
      this.closed.emit();
      this.notices.show(`Pedido ${number} de ${this.name()} aceptado`);
    }
  }

  protected async refuse(reason: string): Promise<void> {
    const refused = await this.action.run(async () => {
      await this.shop.send({
        type: 'pickup.reject',
        payload: {
          orderId: this.pickup().id,
          reason,
          ...(this.blocks() ? { blockCustomer: true } : {}),
        },
      });
    });
    if (refused) {
      this.closed.emit();
      this.notices.show('El cliente ya puede verlo');
    }
  }
}
