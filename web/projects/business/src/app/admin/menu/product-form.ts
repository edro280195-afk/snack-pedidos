import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { formatMoney, Help, Icon, ProductPhoto } from 'shared';
import { AdminOptionGroup, AdminProduct } from '../../api/types';
import { PhotoButtons } from '../../photos/photo-buttons';
import { PhotoDraft } from '../../photos/photo-draft';
import { PhotoUploads } from '../../photos/photo-uploads';
import { WARNING_TEXT } from '../../photos/photo-warning';
import { PhotoProblem, preparePhoto } from '../../photos/prepare-photo';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { CategoryForm } from './category-form';
import { MenuStore } from './menu-store';
import { OptionGroupForm } from './option-group-form';
import { describeGroup } from './option-kinds';
import { readPrice } from './read-price';

/** Lo que se crea o se cambia sin salir del producto. */
type Aside =
  | { readonly kind: 'category' }
  | {
      readonly kind: 'options';
      readonly group: AdminOptionGroup | null;
      /** Cuántos productos más usan esas opciones. */
      readonly others: number;
    };

@Component({
  selector: 'app-product-form',
  imports: [
    CategoryForm,
    FormsModule,
    Help,
    Icon,
    OptionGroupForm,
    PhotoButtons,
    ProblemNote,
    ProductPhoto,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './menu-forms.css'],
  templateUrl: './product-form.html',
})
export class ProductForm {
  private readonly uploads = inject(PhotoUploads);
  private readonly notices = inject(Notices);
  private readonly injector = inject(Injector);
  protected readonly menu = inject(MenuStore);

  /** Nulo para uno nuevo. */
  readonly product = input.required<AdminProduct | null>();
  readonly initialCategory = input<string | null>(null);
  readonly finished = output();

  protected readonly name = linkedSignal(() => this.product()?.name ?? '');
  protected readonly price = linkedSignal(() => this.product()?.basePrice.toString() ?? '');
  protected readonly cost = linkedSignal(() => this.product()?.cost?.toString() ?? '');

  /** "Te quedan $35 por cada uno". Nulo mientras falte alguno de los dos. */
  protected readonly gain = computed(() => {
    const [price, cost] = [readPrice(this.price()), readPrice(this.cost())];
    if (Number.isNaN(price) || Number.isNaN(cost)) {
      return null;
    }

    return price < cost
      ? { loses: true, text: `Pierdes ${formatMoney(cost - price)} por cada uno.` }
      : { loses: false, text: `Te quedan ${formatMoney(price - cost)} por cada uno.` };
  });

  // El menú se vuelve a leer al crear una categoría u opciones desde aquí: eso no borra lo que ya se eligió.
  protected readonly categoryId = linkedSignal(
    () =>
      this.product()?.categoryId ??
      this.initialCategory() ??
      untracked(this.menu.sections).at(0)?.category.id ??
      '',
  );
  protected readonly available = linkedSignal(() => this.product()?.available ?? true);
  protected readonly groupIds = linkedSignal<readonly string[]>(
    () => this.product()?.optionGroupIds ?? [],
  );

  protected readonly aside = signal<Aside | null>(null);
  private readonly asideTitle = viewChild<ElementRef<HTMLElement>>('asideTitle');
  private readonly optionsTitle = viewChild<ElementRef<HTMLElement>>('optionsTitle');
  private readonly categoryTitle = viewChild<ElementRef<HTMLElement>>('categoryTitle');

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
    const { optionGroups, products } = this.menu.catalog();
    return optionGroups
      .filter((group) => group.active)
      .sort((one, other) => place(one.id) - place(other.id))
      .map((group) => ({
        group,
        summary: describeGroup(group),
        others: products.filter(
          ({ id, active, optionGroupIds }) =>
            active && id !== this.product()?.id && optionGroupIds.includes(group.id),
        ).length,
      }));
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

  protected openAside(aside: Aside): void {
    this.aside.set(aside);
    this.focusOn(() => this.asideTitle());
  }

  /** Regresa al producto como estaba, a la parte de donde se salió. */
  protected closeAside(): void {
    const kind = this.aside()?.kind;
    this.aside.set(null);
    this.focusOn(() => (kind === 'category' ? this.categoryTitle() : this.optionsTitle()));
  }

  protected useCategory(id: string | null): void {
    this.categoryId.update((current) => id ?? current);
    this.closeAside();
  }

  /** Quedan marcadas. Si fue una copia, toma el lugar de las originales en este producto. */
  protected useGroup(original: AdminOptionGroup | null, id: string | null): void {
    if (id !== null) {
      this.groupIds.update((ids) =>
        original !== null && ids.includes(original.id)
          ? ids.map((other) => (other === original.id ? id : other))
          : [...ids, id],
      );
    }

    this.closeAside();
  }

  private focusOn(find: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(
      () => {
        find()?.nativeElement.focus();
      },
      { injector: this.injector },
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
        cost: this.cost().trim() ? readPrice(this.cost()) : null,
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
