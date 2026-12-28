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
import { Icon } from 'shared';
import { RecipeAmount } from '../../api/types';
import { looseMeasures } from '../../supplies/quantity';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { entryOf, QuantityEntry, QuantityField, readEntry } from './quantity-field';
import { SuppliesStore } from './supplies-store';

export interface RecipeOwner {
  readonly kind: 'products' | 'options';
  readonly id: string;
  readonly name: string;
  readonly hint: string;
  readonly lines: readonly RecipeAmount[];
}

interface Line {
  readonly supplyId: string;
  readonly entry: QuantityEntry;
}

/** Cuánto lleva de cada insumo, más o menos. */
@Component({
  selector: 'app-recipe-form',
  imports: [Icon, ProblemNote, QuantityField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', '../../supplies/chips.css'],
  styles: `
    .line {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 6px 10px;
      align-items: center;
    }

    .line strong {
      grid-column: 1 / -1;
      overflow-wrap: anywhere;
    }

    .line .button {
      width: 56px;
      padding: 0;
    }

    h3 {
      font: 700 17px/1.4 var(--font-text);
    }
  `,
  template: `
    <div class="stack">
      <p>{{ owner().hint }}</p>
      @for (line of rows(); track line.supply.id) {
        <div class="line">
          <strong>{{ line.supply.name }}</strong>
          <app-quantity-field
            [label]="line.supply.name"
            [measures]="line.measures"
            [entry]="line.entry"
            (entryChange)="write(line.supply.id, $event)"
          />
          <button
            type="button"
            class="button"
            [attr.aria-label]="'Quitar ' + line.supply.name"
            (click)="remove(line.supply.id)"
          >
            <al-icon name="close" [size]="22" />
          </button>
        </div>
      }
      @if (unused().length > 0) {
        <h3>{{ rows().length > 0 ? '¿Qué más lleva?' : '¿Qué lleva?' }}</h3>
        <div class="chips">
          @for (supply of unused(); track supply.id) {
            <button type="button" class="key" (click)="add(supply.id)">{{ supply.name }}</button>
          }
        </div>
      }
      <app-problem-note [message]="problem() ?? action.problem()" />
      <div class="sheet-foot">
        <button
          type="button"
          class="button button-primary"
          [disabled]="action.busy()"
          (click)="save()"
        >
          Guardar
        </button>
      </div>
    </div>
  `,
})
export class RecipeForm {
  readonly owner = input.required<RecipeOwner>();
  readonly finished = output();

  private readonly store = inject(SuppliesStore);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly problem = signal<string | null>(null);

  private readonly lines = linkedSignal<readonly Line[]>(() =>
    this.owner().lines.map(({ supplyId, quantity }) => ({
      supplyId,
      entry: entryOf(quantity, looseMeasures(this.store.supply(supplyId)?.unit ?? 'piece')),
    })),
  );
  protected readonly rows = computed(() =>
    this.lines().flatMap(({ supplyId, entry }) => {
      const supply = this.store.supply(supplyId);
      return supply ? [{ supply, entry, measures: looseMeasures(supply.unit) }] : [];
    }),
  );
  protected readonly unused = computed(() => {
    const used = new Set(this.lines().map((line) => line.supplyId));
    return this.store.supplies().filter((supply) => !used.has(supply.id));
  });

  /** Una pieza es lo más común; lo demás se escribe, y casi siempre son gramos o mililitros. */
  protected add(supplyId: string): void {
    const unit = this.store.supply(supplyId)?.unit ?? 'piece';
    const measures = looseMeasures(unit);
    const entry = {
      text: unit === 'piece' ? '1' : '',
      measure: measures[measures.length - 1].name,
    };
    this.lines.update((lines) => [...lines, { supplyId, entry }]);
  }

  protected write(supplyId: string, entry: QuantityEntry): void {
    this.lines.update((lines) =>
      lines.map((line) => (line.supplyId === supplyId ? { supplyId, entry } : line)),
    );
  }

  protected remove(supplyId: string): void {
    this.lines.update((lines) => lines.filter((line) => line.supplyId !== supplyId));
  }

  protected async save(): Promise<void> {
    const lines = this.rows().map(({ supply, entry, measures }) => ({
      supply,
      quantity: readEntry(entry, measures) ?? 0,
    }));
    const missing = lines.find((line) => line.quantity <= 0);
    this.problem.set(missing ? `Falta cuánto lleva de ${missing.supply.name}.` : null);
    if (missing) {
      return;
    }

    const { kind, id } = this.owner();
    const saved = await this.action.run(() =>
      this.store.saveRecipe(
        kind,
        id,
        lines.map(({ supply, quantity }) => ({ supplyId: supply.id, quantity })),
      ),
    );
    if (saved) {
      this.notices.show('Cantidades guardadas');
      this.finished.emit();
    }
  }
}
