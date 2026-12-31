import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Help, MapPoint, SupplierKind, WEEK } from 'shared';
import { AdminSupplier } from '../../api/types';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { Placed } from '../place/place.types';
import { PlaceFinder } from '../place/place-finder';
import { SupplierPaymentsList } from './supplier-payments';
import { SuppliesStore } from './supplies-store';

const KINDS: readonly {
  readonly kind: SupplierKind;
  readonly name: string;
  readonly example: string;
}[] = [
  { kind: 'visits', name: 'Viene a mi negocio', example: 'Te trae lo que vende' },
  { kind: 'store', name: 'Yo voy a comprar', example: 'City Club, Sam’s, mercado' },
];

/** Las de siempre se ponen de un toque. Las demás se escriben. */
const COMMON_STORES = ['City Club', 'Sam’s Club', 'Costco', 'Central de abastos', 'Mercado'];

const MAX_NAME = 40;
const MAX_ADDRESS = 160;

/** Cada pregunta, dicha según si vienen o si hay que ir. */
const TEXTS = {
  visits: {
    name: 'Cremería Don Beto',
    phoneHelp: 'Si tiene WhatsApp, le mandas el pedido ya escrito desde tu lista de compras.',
    days: '¿Qué días viene?',
    daysHelp: 'Ese día tu lista de compras dice “Hoy viene” y lo pone primero.',
    supplies: '¿Qué te vende?',
  },
  store: {
    name: 'Dulcería El Sol',
    phoneHelp: 'Para preguntar si hay o a cómo está antes de ir.',
    days: '¿Qué días vas?',
    daysHelp: 'Ese día tu lista de compras dice “Hoy te toca ir” y la pone primero.',
    supplies: '¿Qué compras ahí?',
  },
} as const;

@Component({
  selector: 'app-supplier-form',
  imports: [FormsModule, Help, PlaceFinder, ProblemNote, SupplierPaymentsList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', '../../supplies/chips.css'],
  styles: `
    .days {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 8px;
    }

    .days button {
      padding: 0;
    }

    .suggestions {
      margin-top: 8px;
    }

    .suggestions button {
      min-height: var(--touch-customer);
      padding: 0 14px;
      font-size: 16px;
    }

    textarea {
      padding: 12px 18px;
      resize: vertical;
    }

    @media (max-width: 599px) {
      .days {
        grid-template-columns: repeat(4, 1fr);
      }
    }
  `,
  template: `
    @if (supplier(); as known) {
      <app-supplier-payments [supplierId]="known.id" />
    }
    <form (ngSubmit)="save(true)">
      <fieldset aria-label="Cómo le compras">
        <legend class="ask">
          ¿Cómo le compras?
          <al-help
            about="Cómo le compras"
            text="Si te lo traen, guardas qué días viene y le pides por WhatsApp. Si tú vas, guardas dónde queda y qué compras ahí."
          />
        </legend>
        @for (entry of kinds; track entry.kind) {
          <label class="option key">
            <input
              type="radio"
              name="kind"
              [checked]="kind() === entry.kind"
              (change)="kind.set(entry.kind)"
            />
            <span>
              <strong>{{ entry.name }}</strong>
              {{ entry.example }}
            </span>
          </label>
        }
      </fieldset>
      <div class="field">
        <div class="ask">
          <label for="supplier-name">Nombre</label>
          <al-help
            about="Nombre"
            text="Como tú lo conoces. Así sale en tu lista y en tus compras."
          />
        </div>
        <input
          class="input"
          id="supplier-name"
          name="name"
          autocomplete="off"
          maxlength="40"
          required
          [placeholder]="texts().name"
          [(ngModel)]="name"
        />
        @if (suggestions().length > 0) {
          <div class="chips suggestions" role="group" aria-label="Tiendas conocidas">
            @for (store of suggestions(); track store) {
              <button type="button" class="key" (click)="name.set(store)">{{ store }}</button>
            }
          </div>
        }
      </div>
      @if (kind() === 'store') {
        <app-place-finder
          ask="¿Dónde queda?"
          help="Busca la sucursal por su nombre y ciudad, o la dirección. Con el pin, tu lista de compras te lleva justo a la puerta."
          example="City Club Reynosa"
          pinHeading="Deja el pin en la entrada"
          [point]="point()"
          (placed)="place($event)"
        />
        <div class="field">
          <div class="ask">
            <label for="supplier-address">Dirección</label>
            <al-help
              about="Dirección"
              text="Se llena sola al buscar. Puedes corregirla o escribirla tú, por ejemplo con el pasillo del mercado."
            />
          </div>
          <input
            class="input"
            id="supplier-address"
            name="address"
            autocomplete="off"
            maxlength="160"
            placeholder="Opcional"
            [(ngModel)]="address"
          />
        </div>
      } @else {
        <div class="field">
          <div class="ask">
            <label for="supplier-contact">¿Quién te atiende?</label>
            <al-help
              about="Quién te atiende"
              text="Por quién preguntar cuando llamas o cuando llega el pedido."
            />
          </div>
          <input
            class="input"
            id="supplier-contact"
            name="contact"
            autocomplete="off"
            maxlength="40"
            placeholder="Opcional"
            [(ngModel)]="contact"
          />
        </div>
      }
      <div class="field">
        <div class="ask">
          <label for="supplier-phone">Teléfono</label>
          <al-help about="Teléfono" [text]="texts().phoneHelp" />
        </div>
        <input
          class="input"
          id="supplier-phone"
          name="phone"
          type="tel"
          autocomplete="off"
          maxlength="20"
          placeholder="Opcional"
          [(ngModel)]="phone"
        />
      </div>
      <div class="field" role="group" [attr.aria-label]="texts().days">
        <div class="ask">
          {{ texts().days }}
          <al-help [about]="texts().days" [text]="texts().daysHelp" />
        </div>
        <div class="chips days">
          @for (day of week; track day.number) {
            <button
              type="button"
              class="key"
              [attr.aria-pressed]="days().includes(day.number)"
              [attr.aria-label]="day.name"
              (click)="toggleDay(day.number)"
            >
              {{ day.short }}
            </button>
          }
        </div>
      </div>
      @if (store.supplies().length > 0) {
        <div class="field" role="group" [attr.aria-label]="texts().supplies">
          <div class="ask">
            {{ texts().supplies }}
            <al-help
              [about]="texts().supplies"
              text="Al registrar una compra salen primero, y se guarda a cómo te lo dieron para comparar."
            />
          </div>
          <div class="chips">
            @for (supply of store.supplies(); track supply.id) {
              <button
                type="button"
                class="key"
                [attr.aria-pressed]="supplyIds().includes(supply.id)"
                (click)="toggleSupply(supply.id)"
              >
                {{ supply.name }}
              </button>
            }
          </div>
        </div>
      }
      <div class="field">
        <div class="ask">
          <label for="supplier-note">Nota</label>
          <al-help
            about="Nota"
            text="Lo que te conviene recordar: número de socio, horario, compra mínima o cómo pagas."
          />
        </div>
        <textarea
          class="input"
          id="supplier-note"
          name="note"
          rows="2"
          maxlength="200"
          placeholder="Opcional"
          [(ngModel)]="note"
        ></textarea>
      </div>
      <app-problem-note [message]="action.problem()" />
      @if (supplier()?.active) {
        <button
          type="button"
          class="button danger"
          [disabled]="action.busy()"
          (click)="save(false)"
        >
          Ya no le compro
        </button>
      }
      <div class="sheet-foot">
        <button
          type="submit"
          class="button button-primary"
          [disabled]="action.busy() || !name().trim()"
        >
          {{ supplier()?.active === false ? 'Volver a usarlo' : 'Guardar' }}
        </button>
      </div>
    </form>
  `,
})
export class SupplierForm {
  protected readonly store = inject(SuppliesStore);
  private readonly notices = inject(Notices);

  /** Nulo para uno nuevo. */
  readonly supplier = input.required<AdminSupplier | null>();
  readonly finished = output();

  protected readonly week = WEEK;
  protected readonly action = new Action();
  protected readonly kinds = KINDS;
  protected readonly kind = linkedSignal<SupplierKind>(() => this.supplier()?.kind ?? 'visits');
  protected readonly texts = computed(() => TEXTS[this.kind()]);
  protected readonly name = linkedSignal(() => this.supplier()?.name ?? '');
  protected readonly address = linkedSignal(() => this.supplier()?.address ?? '');
  protected readonly note = linkedSignal(() => this.supplier()?.note ?? '');
  protected readonly point = linkedSignal((): MapPoint | null => {
    const known = this.supplier();
    return known === null || known.latitude === null || known.longitude === null
      ? null
      : { latitude: known.latitude, longitude: known.longitude };
  });

  /** Solo al agregar una tienda y mientras no tenga nombre. Las que ya se guardaron no se repiten. */
  protected readonly suggestions = computed(() => {
    const known = this.store.content().suppliers.map((supplier) => supplier.name);
    return this.supplier() === null && this.kind() === 'store' && !this.name().trim()
      ? COMMON_STORES.filter((store) => !known.includes(store))
      : [];
  });
  protected readonly contact = linkedSignal(() => this.supplier()?.contactName ?? '');
  protected readonly phone = linkedSignal(() => this.supplier()?.phone ?? '');
  protected readonly days = linkedSignal<readonly number[]>(() => this.supplier()?.visitDays ?? []);
  protected readonly supplyIds = linkedSignal<readonly string[]>(
    () => this.supplier()?.supplies.map((item) => item.supplyId) ?? [],
  );

  /** Al buscar una sucursal se llena su dirección y, si no tenía, su nombre. */
  protected place({ point, place, searched }: Placed): void {
    this.point.set(point);
    if (place !== null && (searched || !this.address().trim())) {
      const where = [place.address || place.title, place.city];
      this.address.set(
        [...new Set(where)]
          .filter((part) => part)
          .join(', ')
          .slice(0, MAX_ADDRESS),
      );
      if (searched && place.kind === 'spot' && !this.name().trim()) {
        this.name.set(place.title.slice(0, MAX_NAME));
      }
    }
  }

  protected toggleDay(day: number): void {
    this.days.update((days) => toggle(days, day));
  }

  protected toggleSupply(id: string): void {
    this.supplyIds.update((ids) => toggle(ids, id));
  }

  protected async save(active: boolean): Promise<void> {
    const kind = this.kind();
    const address = (kind === 'store' && this.address().trim()) || null;
    const point = address === null ? null : this.point();
    const saved = await this.action.run(() =>
      this.store.saveSupplier(this.supplier(), {
        name: this.name().trim(),
        kind,
        address,
        latitude: point?.latitude ?? null,
        longitude: point?.longitude ?? null,
        note: this.note().trim() || null,
        contactName: (kind === 'visits' && this.contact().trim()) || null,
        phone: this.phone().trim() || null,
        visitDays: [...this.days()].sort(),
        supplyIds: this.supplyIds(),
        active,
      }),
    );
    if (saved) {
      this.notices.show(active ? 'Guardado' : 'Ya no está en tus proveedores');
      this.finished.emit();
    }
  }
}

const toggle = <T>(list: readonly T[], item: T): readonly T[] =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];
