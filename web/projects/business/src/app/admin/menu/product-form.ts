import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ProductPhoto } from 'shared';
import { AdminProduct } from '../../api/types';
import { PhotoButtons } from '../../photos/photo-buttons';
import { PhotoDraft } from '../../photos/photo-draft';
import { PhotoUploads } from '../../photos/photo-uploads';
import { WARNING_TEXT } from '../../photos/photo-warning';
import { PhotoProblem, preparePhoto } from '../../photos/prepare-photo';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { MenuStore } from './menu-store';
import { readPrice } from './read-price';

@Component({
  selector: 'app-product-form',
  imports: [FormsModule, PhotoButtons, ProblemNote, ProductPhoto],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './menu-forms.css'],
  templateUrl: './product-form.html',
})
export class ProductForm {
  private readonly uploads = inject(PhotoUploads);
  private readonly notices = inject(Notices);
  protected readonly menu = inject(MenuStore);

  /** Nulo para uno nuevo. */
  readonly product = input.required<AdminProduct | null>();
  readonly initialCategory = input<string | null>(null);
  readonly finished = output();

  protected readonly name = linkedSignal(() => this.product()?.name ?? '');
  protected readonly price = linkedSignal(() => this.product()?.basePrice.toString() ?? '');
  protected readonly categoryId = linkedSignal(
    () =>
      this.product()?.categoryId ??
      this.initialCategory() ??
      this.menu.sections().at(0)?.category.id ??
      '',
  );
  protected readonly available = linkedSignal(() => this.product()?.available ?? true);
  protected readonly groupIds = linkedSignal<readonly string[]>(
    () => this.product()?.optionGroupIds ?? [],
  );

  protected readonly draft = signal<PhotoDraft | null>(null);
  protected readonly preparing = signal(false);
  protected readonly photoProblem = signal<string | null>(null);
  protected readonly warning = computed(() => {
    const warning = this.draft()?.warning;
    return warning ? WARNING_TEXT[warning] : null;
  });
  /** Primero las que ya lleva, en el orden en que se preguntan. No se mueven al marcarlas. */
  protected readonly groups = computed(() => {
    const used = this.product()?.optionGroupIds ?? [];
    const place = (id: string): number => (used.includes(id) ? used.indexOf(id) : used.length);
    return this.menu
      .catalog()
      .optionGroups.filter((group) => group.active)
      .sort((one, other) => place(one.id) - place(other.id));
  });
  protected readonly drawing = computed(
    () =>
      this.menu.catalog().categories.find((category) => category.id === this.categoryId())
        ?.artKey ?? 'papas',
  );
  protected readonly action = new Action();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.draft()?.discard());
  }

  protected async usePhoto(files: readonly File[]): Promise<void> {
    const file = files.at(0);
    if (!file || this.preparing()) {
      return;
    }

    this.preparing.set(true);
    this.photoProblem.set(null);
    try {
      const draft = new PhotoDraft(await preparePhoto(file), (photo) => this.uploads.send(photo));
      this.draft()?.discard();
      this.draft.set(draft);

      // Se sube mientras escriben el nombre y el precio.
      draft.start();
    } catch (error: unknown) {
      this.photoProblem.set(
        error instanceof PhotoProblem ? error.message : 'No pudimos usar esa foto. Elige otra.',
      );
    } finally {
      this.preparing.set(false);
    }
  }

  protected toggleGroup(id: string): void {
    this.groupIds.update((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  }

  protected async save(active: boolean): Promise<void> {
    const product = this.product();
    const available = this.available();
    const saved = await this.action.run(async () => {
      const photo = await this.draft()?.ready();
      await this.menu.saveProduct(product, {
        categoryId: this.categoryId(),
        name: this.name().trim(),
        basePrice: readPrice(this.price()),
        photoId: photo?.id ?? product?.photoId ?? null,
        ...(available === (product?.available ?? true) ? {} : { available }),
        active,
        optionGroupIds: this.groupIds(),
      });
    });
    if (saved) {
      this.notices.show(active ? 'Guardado' : 'Ya no está en el menú');
      this.finished.emit();
    }
  }
}
