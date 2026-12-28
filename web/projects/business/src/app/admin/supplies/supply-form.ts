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
import { SupplyMeasure, SupplyUnit } from 'shared';
import { AdminSupply } from '../../api/types';
import { looseMeasures, measuresOf } from '../../supplies/quantity';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { entryOf, QuantityEntry, QuantityField, readEntry } from './quantity-field';
import { SuppliesStore } from './supplies-store';

const UNITS: readonly {
  readonly unit: SupplyUnit;
  readonly name: string;
  readonly sample: string;
}[] = [
  { unit: 'piece', name: 'Por pieza', sample: 'Vasos, panes' },
  { unit: 'gram', name: 'Por peso', sample: 'Queso, elote' },
  { unit: 'milliliter', name: 'Líquido', sample: 'Crema, salsa' },
];

const PACKS = ['bolsa', 'caja', 'paquete', 'costal', 'bote', 'garrafón'];

@Component({
  selector: 'app-supply-form',
  imports: [FormsModule, ProblemNote, QuantityField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  styles: `
    .units {
      grid-template-columns: repeat(3, 1fr);
    }

    .units .option {
      padding: 12px;
    }

    @media (max-width: 599px) {
      .units {
        grid-template-columns: 1fr;
      }

      .units .option {
        min-height: 60px;
        padding: 8px 16px;
      }
    }
  `,
  template: `
    <form (ngSubmit)="save(true)">
      <label class="field">
        Nombre
        <input
          class="input"
          name="name"
          autocomplete="off"
          maxlength="40"
          placeholder="Vaso grande"
          required
          [(ngModel)]="name"
        />
      </label>
      @if (supply() === null) {
        <fieldset class="units">
          <legend>¿Cómo se mide?</legend>
          @for (option of units; track option.unit) {
            <label class="option key">
              <input
                type="radio"
                name="unit"
                [checked]="unit() === option.unit"
                (change)="unit.set(option.unit)"
              />
              <strong>{{ option.name }}</strong> {{ option.sample }}
            </label>
          }
        </fieldset>
      }
      <label class="field">
        ¿Cómo lo compras?
        <select class="input" name="pack" [(ngModel)]="pack">
          <option value="">Suelto</option>
          @for (option of packs(); track option) {
            <option [value]="option">Por {{ option }}</option>
          }
          <option value="*">Otro</option>
        </select>
      </label>
      @if (pack() === '*') {
        <label class="field">
          ¿Cómo se llama?
          <input
            class="input"
            name="other-pack"
            autocomplete="off"
            maxlength="20"
            placeholder="cubeta"
            [(ngModel)]="otherPack"
          />
        </label>
      }
      @if (pack()) {
        <div class="field">
          ¿Cuánto trae?
          <app-quantity-field label="Cuánto trae" [measures]="loose()" [(entry)]="packEntry" />
        </div>
      }
      @if (supply() === null) {
        <div class="field">
          ¿Cuánto tienes hoy?
          <app-quantity-field label="Cuánto tienes hoy" [measures]="measures()" [(entry)]="stock" />
        </div>
      }
      <div class="field">
        Avísame cuando queden
        <app-quantity-field
          label="Avísame cuando queden"
          [measures]="measures()"
          [(entry)]="minimum"
        />
        <small>También avisamos si ya no alcanza para los pedidos.</small>
      </div>
      <app-problem-note [message]="problem() ?? action.problem()" />
      @if (supply()?.active) {
        <button
          type="button"
          class="button danger"
          [disabled]="action.busy()"
          (click)="save(false)"
        >
          Ya no lo uso
        </button>
      }
      <div class="sheet-foot">
        <button
          type="submit"
          class="button button-primary"
          [disabled]="action.busy() || !name().trim()"
        >
          {{ supply()?.active === false ? 'Volver a usarlo' : 'Guardar' }}
        </button>
      </div>
    </form>
  `,
})
export class SupplyForm {
  private readonly store = inject(SuppliesStore);
  private readonly notices = inject(Notices);

  /** Nulo para uno nuevo. */
  readonly supply = input.required<AdminSupply | null>();
  readonly finished = output();

  protected readonly units = UNITS;
  protected readonly action = new Action();
  protected readonly problem = signal<string | null>(null);

  protected readonly name = linkedSignal(() => this.supply()?.name ?? '');
  protected readonly unit = linkedSignal<SupplyUnit>(() => this.supply()?.unit ?? 'piece');
  protected readonly loose = computed(() => looseMeasures(this.unit()));

  /** Vacío es suelto y "*" es una que se escribe. */
  protected readonly pack = linkedSignal(() => this.supply()?.purchaseUnitName ?? '');
  protected readonly packs = computed(() => {
    const current = this.supply()?.purchaseUnitName;
    return current && !PACKS.includes(current) ? [current, ...PACKS] : PACKS;
  });
  protected readonly otherPack = signal('');
  protected readonly packEntry = linkedSignal<QuantityEntry>(() =>
    entryOf(this.supply()?.purchaseUnitQuantity ?? null, this.loose()),
  );

  /** Como quedará el insumo, para poder escribir "3 bolsas" desde aquí. */
  private readonly measured = computed<SupplyMeasure>(() => {
    const name = (this.pack() === '*' ? this.otherPack() : this.pack()).trim().toLowerCase();
    const quantity = readEntry(this.packEntry(), this.loose());
    return name && quantity
      ? { unit: this.unit(), purchaseUnitName: name, purchaseUnitQuantity: quantity }
      : { unit: this.unit(), purchaseUnitName: null, purchaseUnitQuantity: null };
  });
  protected readonly measures = computed(() => measuresOf(this.measured()));

  protected readonly minimum = linkedSignal<QuantityEntry>(() => {
    const supply = this.supply();
    return supply
      ? entryOf(supply.minStock, measuresOf(supply))
      : { text: '', measure: this.loose()[0].name };
  });
  protected readonly stock = linkedSignal<QuantityEntry>(() => ({
    text: '',
    measure: this.loose()[0].name,
  }));

  protected async save(active: boolean): Promise<void> {
    const minStock = readEntry(this.fit(this.minimum()), this.measures());
    const stock = readEntry(this.fit(this.stock()), this.measures());
    const isNew = this.supply() === null;
    const problem =
      this.pack() && this.measured().purchaseUnitName === null
        ? 'Falta cómo lo compras y cuánto trae.'
        : isNew && stock === null
          ? 'Falta cuánto tienes hoy.'
          : null;
    this.problem.set(problem);
    if (problem !== null) {
      return;
    }

    const saved = await this.action.run(() =>
      this.store.saveSupply(this.supply(), {
        ...this.measured(),
        name: this.name().trim(),
        minStock: minStock ?? 0,
        stock: isNew ? stock : null,
        active,
      }),
    );
    if (saved) {
      this.notices.show(active ? 'Guardado' : 'Ya no está en tus insumos');
      this.finished.emit();
    }
  }

  /** Si se quitó la bolsa después de escribir "3 bolsas", cuenta en la primera medida que se ve. */
  private fit(entry: QuantityEntry): QuantityEntry {
    const known = this.measures().some((measure) => measure.name === entry.measure);
    return known ? entry : { ...entry, measure: this.measures()[0].name };
  }
}
