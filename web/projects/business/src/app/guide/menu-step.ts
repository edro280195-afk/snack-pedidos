import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Icon, isValidAmount, Sheet } from 'shared';
import { PlanView } from '../api/types';
import { CategoryForm } from '../admin/menu/category-form';
import { MenuStore } from '../admin/menu/menu-store';
import { ProductForm } from '../admin/menu/product-form';
import { readPrice } from '../admin/menu/read-price';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { ProblemNote } from '../ui/problem-note';

/** Un precio en la lista, sea de un producto o de una opción. */
interface PriceRow {
  readonly id: string;
  readonly name: string;
  readonly price: number;
}

type Open =
  { readonly kind: 'category' } | { readonly kind: 'product'; readonly categoryId: string };

/** Elegir con qué menú empezar y revisar todos los precios en una sola lista. */
@Component({
  selector: 'app-menu-step',
  imports: [CategoryForm, FormsModule, Icon, ProblemNote, ProductForm, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './menu-step.css',
  template: `
    @if (menu.failed()) {
      <p>No pudimos cargar tu menú.</p>
      <button type="button" class="button" (click)="menu.reload()">Reintentar</button>
    } @else if (!menu.loaded()) {
      <p role="status">Cargando…</p>
    } @else if (menu.catalog().categories.length === 0) {
      <div class="choices">
        <button type="button" class="choice key" [disabled]="action.busy()" (click)="useTemplate()">
          <al-icon name="chips" [size]="44" />
          <strong>Menú de ejemplo</strong>
          <span>12 antojos ya listos. Les pones tu precio.</span>
        </button>
        <button
          type="button"
          class="choice key"
          [disabled]="action.busy()"
          (click)="open.set({ kind: 'category' })"
        >
          <al-icon name="plus" [size]="44" />
          <strong>Empezar en blanco</strong>
          <span>Agregas tus productos uno por uno.</span>
        </button>
      </div>
      <app-problem-note [message]="action.problem()" />
    } @else {
      <form (ngSubmit)="savePrices()">
        @if (hasSamplePrices()) {
          <p class="sample">
            <al-icon name="warning" [size]="24" /> Estos precios son de ejemplo. Pon los tuyos.
          </p>
        }
        @for (section of sections(); track section.id) {
          <fieldset>
            <legend>{{ section.name }}</legend>
            @for (row of section.rows; track row.id) {
              <label>
                <span>{{ row.name }}</span>
                <span class="money">
                  {{ section.isExtra ? '+$' : '$' }}
                  <input
                    class="input"
                    inputmode="decimal"
                    autocomplete="off"
                    maxlength="9"
                    [name]="row.id"
                    [class.wrong]="wrong().has(row.id)"
                    [attr.aria-invalid]="wrong().has(row.id)"
                    [ngModel]="textOf(row)"
                    (ngModelChange)="write(row.id, $event)"
                  />
                </span>
              </label>
            }
            @if (!section.isExtra) {
              <button
                type="button"
                class="button"
                (click)="open.set({ kind: 'product', categoryId: section.id })"
              >
                <al-icon name="plus" [size]="20" /> Agregar a {{ section.name }}
              </button>
            }
          </fieldset>
        }
        <button type="button" class="button" (click)="open.set({ kind: 'category' })">
          <al-icon name="plus" [size]="20" /> Agregar categoría
        </button>
        <app-problem-note
          [message]="wrong().size > 0 ? 'Revisa los precios marcados.' : action.problem()"
        />
        @if (hasSamplePrices() || hasChanges()) {
          <button type="submit" class="button save" [disabled]="action.busy() || wrong().size > 0">
            <al-icon name="check" [size]="22" />
            {{ hasSamplePrices() ? 'Sí, son mis precios' : 'Guardar precios' }}
          </button>
        }
      </form>
    }

    @if (open(); as sheet) {
      @if (sheet.kind === 'product') {
        <al-sheet heading="Agregar producto" (closed)="open.set(null)">
          <app-product-form
            [product]="null"
            [initialCategory]="sheet.categoryId"
            (finished)="open.set(null)"
          />
        </al-sheet>
      } @else {
        <al-sheet heading="Agregar categoría" (closed)="open.set(null)">
          <app-category-form [category]="null" (finished)="open.set(null)" />
        </al-sheet>
      }
    }
    @if (leaving()) {
      <al-sheet heading="¿Guardar tus precios?" (closed)="answer(false)">
        <div class="leaving">
          <p>Cambiaste precios y todavía no los guardas.</p>
          <app-problem-note
            [message]="wrong().size > 0 ? 'Revisa los precios marcados.' : action.problem()"
          />
          <div>
            <button type="button" class="button" (click)="answer(true)">No guardar</button>
            <button
              type="button"
              class="button button-primary"
              [disabled]="action.busy() || wrong().size > 0"
              (click)="saveAndLeave()"
            >
              Guardar
            </button>
          </div>
        </div>
      </al-sheet>
    }
  `,
})
export class MenuStep {
  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  protected readonly menu = inject(MenuStore);
  protected readonly action = new Action();
  protected readonly open = signal<Open | null>(null);
  private readonly plan = httpResource<PlanView>(() => '/api/admin/plan');
  protected readonly hasSamplePrices = computed(
    () => this.plan.hasValue() && this.plan.value().hasSamplePrices,
  );

  /** Solo lo que se ha tecleado. Lo demás conserva el precio guardado. */
  private readonly written = signal<ReadonlyMap<string, string>>(new Map());
  private readonly products = computed(() =>
    this.menu.sections().map(({ category, products }) => ({
      id: category.id,
      name: category.name,
      isExtra: false,
      rows: products.map(({ id, name, basePrice }): PriceRow => ({ id, name, price: basePrice })),
    })),
  );
  private readonly options = computed(() =>
    this.menu
      .catalog()
      .optionGroups.filter((group) => group.active && group.kind !== 'remove')
      .map((group) => ({
        id: group.id,
        name: group.name,
        isExtra: true,
        rows: group.options.flatMap(({ id, name, priceDelta }): PriceRow[] =>
          id === null ? [] : [{ id, name, price: priceDelta }],
        ),
      })),
  );
  protected readonly sections = computed(() => [...this.products(), ...this.options()]);
  protected readonly wrong = computed(
    () =>
      new Set(
        [...this.written()].filter(([, text]) => !isValidAmount(readPrice(text))).map(([id]) => id),
      ),
  );
  protected readonly hasChanges = computed(() => this.written().size > 0);

  protected textOf(row: PriceRow): string {
    return this.written().get(row.id) ?? row.price.toString();
  }

  protected write(id: string, text: string): void {
    this.written.update((written) => new Map(written).set(id, text));
  }

  /** Quien va a otro paso con precios sin guardar todavía decide qué hacer con ellos. */
  protected readonly leaving = signal<((canLeave: boolean) => void) | null>(null);

  canLeave(): boolean | Promise<boolean> {
    return (
      !this.hasChanges() ||
      new Promise((resolve) => {
        this.leaving.set(resolve);
      })
    );
  }

  protected answer(canLeave: boolean): void {
    this.leaving()?.(canLeave);
    this.leaving.set(null);
  }

  protected async saveAndLeave(): Promise<void> {
    if (await this.savePrices()) {
      this.answer(true);
    }
  }

  protected useTemplate(): Promise<boolean> {
    return this.action.run(async () => {
      await this.menu.useTemplate();
      this.plan.reload();
    });
  }

  protected savePrices(): Promise<boolean> {
    return this.action.run(async () => {
      await firstValueFrom(
        this.http.put('/api/admin/plan/prices', {
          products: this.pricesOf(this.products()),
          options: this.pricesOf(this.options()),
        }),
      );
      this.menu.reload();
      this.plan.reload();
      this.written.set(new Map());
      this.notices.show('Precios guardados');
    });
  }

  private pricesOf(sections: readonly { readonly rows: readonly PriceRow[] }[]) {
    return sections
      .flatMap((section) => section.rows)
      .map((row) => ({ id: row.id, price: readPrice(this.textOf(row)) }));
  }
}
