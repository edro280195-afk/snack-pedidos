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
import { DRAWINGS } from 'shared';
import { AdminCategory } from '../../api/types';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { MenuStore } from './menu-store';

@Component({
  selector: 'app-category-form',
  imports: [FormsModule, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './menu-forms.css'],
  template: `
    <form (ngSubmit)="save(true)">
      <label class="field">
        Nombre
        <input
          class="input"
          name="name"
          autocomplete="off"
          maxlength="40"
          placeholder="Elotes"
          required
          [(ngModel)]="name"
        />
      </label>
      <fieldset class="drawings">
        <legend>Dibujo para lo que no tenga foto</legend>
        @for (item of drawings; track item.key) {
          <label class="drawing key">
            <input
              type="radio"
              name="drawing"
              [checked]="drawing() === item.key"
              (change)="drawing.set(item.key)"
            />
            <img
              [src]="'arte/' + item.key + '-160.webp'"
              [alt]="item.name"
              width="96"
              height="96"
            />
          </label>
        }
      </fieldset>
      <app-problem-note [message]="action.problem()" />
      @if (category()?.active) {
        @if (hasProducts()) {
          <p class="soft">Para quitarla, primero mueve o quita sus productos.</p>
        } @else {
          <button
            type="button"
            class="button danger"
            [disabled]="action.busy()"
            (click)="save(false)"
          >
            Quitar del menú
          </button>
        }
      }
      <div class="sheet-foot">
        <button
          type="submit"
          class="button button-primary"
          [disabled]="action.busy() || !name().trim()"
        >
          {{ category()?.active === false ? 'Regresar al menú' : 'Guardar' }}
        </button>
      </div>
    </form>
  `,
})
export class CategoryForm {
  private readonly menu = inject(MenuStore);
  private readonly notices = inject(Notices);

  /** Nulo para una nueva. */
  readonly category = input.required<AdminCategory | null>();
  readonly finished = output();

  protected readonly drawings = Object.entries(DRAWINGS).map(([key, name]) => ({ key, name }));
  protected readonly name = linkedSignal(() => this.category()?.name ?? '');
  protected readonly drawing = linkedSignal<string>(() => this.category()?.artKey ?? 'papas');
  protected readonly hasProducts = computed(() =>
    this.menu
      .catalog()
      .products.some((product) => product.active && product.categoryId === this.category()?.id),
  );
  protected readonly action = new Action();

  protected async save(active: boolean): Promise<void> {
    const saved = await this.action.run(() =>
      this.menu.saveCategory(this.category(), {
        name: this.name().trim(),
        artKey: this.drawing(),
        active,
      }),
    );
    if (saved) {
      this.notices.show(active ? 'Guardado' : 'Ya no está en el menú');
      this.finished.emit();
    }
  }
}
