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
import { Icon } from 'shared';
import { AdminOptionGroup, OptionGroupKind } from '../../api/types';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { MenuStore } from './menu-store';
import { KINDS } from './option-kinds';
import { readPrice } from './read-price';

interface Line {
  /** Solo para esta pantalla: una opción nueva todavía no tiene id. */
  readonly key: number;
  readonly id: string | null;
  readonly name: string;
  readonly price: string;
  readonly isDefault: boolean;
}

let lastKey = 0;
const emptyLine = (isDefault = false): Line => ({
  key: ++lastKey,
  id: null,
  name: '',
  price: '',
  isDefault,
});

@Component({
  selector: 'app-option-group-form',
  imports: [FormsModule, Icon, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './menu-forms.css'],
  templateUrl: './option-group-form.html',
})
export class OptionGroupForm {
  private readonly menu = inject(MenuStore);
  private readonly notices = inject(Notices);

  /** Nulo para uno nuevo. */
  readonly group = input.required<AdminOptionGroup | null>();
  readonly finished = output();

  protected readonly kinds = KINDS;
  protected readonly name = linkedSignal(() => this.group()?.name ?? '');
  protected readonly kind = linkedSignal<OptionGroupKind>(() => this.group()?.kind ?? 'choice');
  protected readonly lines = linkedSignal<readonly Line[]>(
    () =>
      this.group()?.options.map((option) => ({
        key: ++lastKey,
        id: option.id,
        name: option.name,
        price: option.priceDelta > 0 ? option.priceDelta.toString() : '',
        isDefault: option.isDefault,
      })) ?? [emptyLine(true), emptyLine()],
  );
  private readonly chosenMax = linkedSignal(() => this.group()?.maxSelect ?? null);

  /** Un renglón sin nombre no cuenta: es el que quedó listo para la siguiente. */
  protected readonly named = computed(() => this.lines().filter((line) => line.name.trim()));

  /** Mientras no digan otra cosa, se pueden pedir todos los extras. */
  protected readonly max = computed(() =>
    Math.max(1, Math.min(this.chosenMax() ?? this.named().length, this.named().length)),
  );
  protected readonly action = new Action();

  protected change(key: number, changes: Partial<Line>): void {
    this.lines.update((lines) =>
      lines.map((line) => (line.key === key ? { ...line, ...changes } : line)),
    );
  }

  protected choose(key: number): void {
    this.lines.update((lines) => lines.map((line) => ({ ...line, isDefault: line.key === key })));
  }

  protected add(): void {
    this.lines.update((lines) => [...lines, emptyLine(lines.length === 0)]);
  }

  protected remove(key: number): void {
    this.lines.update((lines) => lines.filter((line) => line.key !== key));
  }

  protected changeMax(by: number): void {
    this.chosenMax.set(Math.max(1, Math.min(this.max() + by, this.named().length)));
  }

  protected async save(active: boolean): Promise<void> {
    const kind = this.kind();
    const saved = await this.action.run(() =>
      this.menu.saveOptionGroup(this.group(), {
        name: this.name().trim(),
        kind,
        maxSelect: this.max(),
        active,
        options: this.named().map((line) => ({
          id: line.id,
          name: line.name.trim(),
          priceDelta: kind === 'remove' || !line.price.trim() ? 0 : readPrice(line.price),
          isDefault: kind === 'choice' && line.isDefault,
        })),
      }),
    );
    if (saved) {
      this.notices.show(active ? 'Guardado' : 'Ya no está en el menú');
      this.finished.emit();
    }
  }
}
