import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { formatMoney, Icon, optionLabel, Sheet } from 'shared';
import { AdminOptionGroup } from '../../api/types';
import { PageHeader } from '../../ui/page-header';
import { MenuStore } from './menu-store';
import { OptionGroupForm } from './option-group-form';
import { KINDS } from './option-kinds';

@Component({
  selector: 'app-options-page',
  imports: [Icon, OptionGroupForm, PageHeader, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  styles: `
    /* Aquí no hay círculo de persona con qué alinearse. */
    .row .tags {
      padding-left: 0;
    }
  `,
  template: `
    <app-page-header heading="Opciones" [back]="{ path: '/administrar/menu', name: 'Menú' }">
      <button
        type="button"
        class="button button-primary main-action"
        (click)="open.set({ group: null })"
      >
        <al-icon name="plus" [size]="22" />
        <span>Agregar <span class="phone-hidden">opciones</span></span>
      </button>
    </app-page-header>

    @if (menu.failed()) {
      <p>No pudimos cargar tus opciones.</p>
      <button type="button" class="button" (click)="menu.reload()">Reintentar</button>
    } @else {
      <ul class="list pairs">
        @for (row of rows(); track row.group.id) {
          <li>
            <button
              type="button"
              class="row key"
              [class.off]="!row.group.active"
              (click)="open.set({ group: row.group })"
            >
              <span class="main">
                <strong>{{ row.group.name }}</strong>
                <span class="soft">{{ row.summary }}</span>
              </span>
              <span class="tags">
                <span class="tag">{{ row.kind }}</span>
                <span class="tag">{{ row.usage }}</span>
              </span>
            </button>
          </li>
        } @empty {
          <li class="soft">
            {{
              menu.loaded()
                ? 'Tamaños, extras y lo que se puede quitar. Los usas en varios productos.'
                : 'Cargando…'
            }}
          </li>
        }
      </ul>
    }

    @if (open(); as sheet) {
      <al-sheet [heading]="sheet.group?.name ?? 'Agregar opciones'" (closed)="open.set(null)">
        <app-option-group-form [group]="sheet.group" (finished)="open.set(null)" />
      </al-sheet>
    }
  `,
})
export class OptionsPage {
  protected readonly menu = inject(MenuStore);
  protected readonly open = signal<{ readonly group: AdminOptionGroup | null } | null>(null);

  protected readonly rows = computed(() => {
    const { optionGroups, products } = this.menu.catalog();
    return optionGroups
      .map((group) => {
        const used = products.filter(
          (product) => product.active && product.optionGroupIds.includes(group.id),
        ).length;
        return {
          group,
          kind: KINDS.find((entry) => entry.kind === group.kind)?.name ?? '',
          summary: describe(group),
          usage: group.active
            ? used === 1
              ? 'En 1 producto'
              : `En ${String(used)} productos`
            : 'Fuera del menú',
        };
      })
      .sort((a, b) => Number(b.group.active) - Number(a.group.active));
  });
}

function describe(group: AdminOptionGroup): string {
  return group.options
    .map((option) => {
      const name = optionLabel({ name: option.name, kind: group.kind });
      return option.priceDelta > 0 ? `${name} +${formatMoney(option.priceDelta)}` : name;
    })
    .join(', ');
}
