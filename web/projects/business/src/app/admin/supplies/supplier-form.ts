import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { WEEK } from 'shared';
import { AdminSupplier } from '../../api/types';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { SuppliesStore } from './supplies-store';

@Component({
  selector: 'app-supplier-form',
  imports: [FormsModule, ProblemNote],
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

    @media (max-width: 599px) {
      .days {
        grid-template-columns: repeat(4, 1fr);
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
          placeholder="Cremería Don Beto"
          required
          [(ngModel)]="name"
        />
      </label>
      <label class="field">
        ¿Quién te atiende?
        <input
          class="input"
          name="contact"
          autocomplete="off"
          maxlength="40"
          placeholder="Opcional"
          [(ngModel)]="contact"
        />
      </label>
      <label class="field">
        Teléfono
        <input
          class="input"
          name="phone"
          type="tel"
          autocomplete="off"
          maxlength="20"
          placeholder="Opcional"
          [(ngModel)]="phone"
        />
      </label>
      <div class="field" role="group" aria-label="Días que te visita">
        ¿Qué días te visita?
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
        <div class="field" role="group" aria-label="Qué te vende">
          ¿Qué te vende?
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
  protected readonly name = linkedSignal(() => this.supplier()?.name ?? '');
  protected readonly contact = linkedSignal(() => this.supplier()?.contactName ?? '');
  protected readonly phone = linkedSignal(() => this.supplier()?.phone ?? '');
  protected readonly days = linkedSignal<readonly number[]>(() => this.supplier()?.visitDays ?? []);
  protected readonly supplyIds = linkedSignal<readonly string[]>(
    () => this.supplier()?.supplies.map((item) => item.supplyId) ?? [],
  );

  protected toggleDay(day: number): void {
    this.days.update((days) => toggle(days, day));
  }

  protected toggleSupply(id: string): void {
    this.supplyIds.update((ids) => toggle(ids, id));
  }

  protected async save(active: boolean): Promise<void> {
    const saved = await this.action.run(() =>
      this.store.saveSupplier(this.supplier(), {
        name: this.name().trim(),
        contactName: this.contact().trim() || null,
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
