import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Icon, ProductPhoto } from 'shared';
import { AdminProduct } from '../../api/types';
import { readProblem } from '../../api/problem';
import { PhotoButtons } from '../../photos/photo-buttons';
import { PhotoDraft } from '../../photos/photo-draft';
import { PhotoUploads } from '../../photos/photo-uploads';
import { WARNING_TEXT } from '../../photos/photo-warning';
import { PhotoProblem, preparePhoto } from '../../photos/prepare-photo';
import { PageHeader } from '../../ui/page-header';
import { ProblemNote } from '../../ui/problem-note';
import { MenuStore } from './menu-store';

interface Assigned {
  readonly draft: PhotoDraft;
  readonly state: 'saving' | 'saved' | 'failed';
}

/** Carga en grupo: se eligen todas las fotos juntas y se toca a qué producto va cada una. */
@Component({
  selector: 'app-photos-page',
  imports: [Icon, NgTemplateOutlet, PageHeader, PhotoButtons, ProblemNote, ProductPhoto],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './menu.css', './photos.css'],
  templateUrl: './photos-page.html',
})
export class PhotosPage {
  /** Dentro del arranque guiado, que ya trae su título. */
  readonly guided = input(false);

  private readonly uploads = inject(PhotoUploads);
  protected readonly menu = inject(MenuStore);

  private closed = false;
  private readonly used: PhotoDraft[] = [];
  protected readonly preparing = signal(0);
  protected readonly waiting = signal<readonly PhotoDraft[]>([]);
  protected readonly assigned = signal<ReadonlyMap<string, Assigned>>(new Map());
  protected readonly problem = signal<string | null>(null);

  protected readonly current = computed(() => this.waiting().at(0) ?? null);
  protected readonly warning = computed(() => {
    const warning = this.current()?.warning;
    return warning ? WARNING_TEXT[warning] : null;
  });

  private readonly onSale = computed(() =>
    this.menu.sections().flatMap((section) => section.products),
  );

  /** Primero lo que no tiene foto. Al guardar nadie cambia de lugar: se movería justo al ir a tocarlo. */
  private readonly places = linkedSignal<readonly AdminProduct[], readonly string[]>({
    source: this.onSale,
    computation: (products, previous) =>
      previous && previous.value.length > 0
        ? previous.value
        : [
            ...products.filter((product) => product.photoId === null),
            ...products.filter((product) => product.photoId !== null),
          ].map((product) => product.id),
  });
  protected readonly products = computed(() =>
    this.places()
      .map((id) => this.onSale().find((product) => product.id === id))
      .filter((product) => product !== undefined),
  );
  protected readonly missing = computed(
    () => this.menu.withoutPhoto().filter((product) => !this.assigned().has(product.id)).length,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.closed = true;
      for (const draft of [...this.used, ...this.waiting()]) {
        draft.discard();
      }
    });
  }

  /** Una por una, para no llenar la memoria de un celular con doce fotos grandes abiertas a la vez. */
  protected async add(files: readonly File[]): Promise<void> {
    this.problem.set(null);
    this.preparing.update((count) => count + files.length);
    const problems: string[] = [];
    for (const file of files) {
      try {
        const draft = new PhotoDraft(await preparePhoto(file), (photo) => this.uploads.send(photo));
        if (this.closed) {
          draft.discard();
          return;
        }

        this.waiting.update((waiting) => [...waiting, draft]);
        draft.start();
      } catch (error: unknown) {
        problems.push(error instanceof PhotoProblem ? error.message : 'No pudimos usar una foto.');
      }

      this.preparing.update((count) => count - 1);
    }

    const first = problems.at(0);
    if (first) {
      this.problem.set(
        problems.length === 1
          ? first
          : `${String(problems.length)} fotos no se pudieron usar. ${first}`,
      );
    }
  }

  protected skip(): void {
    this.current()?.discard();
    this.waiting.update((waiting) => waiting.slice(1));
  }

  protected async tap(product: AdminProduct): Promise<void> {
    const before = this.assigned().get(product.id);
    if (before?.state === 'saving') {
      return;
    }

    const draft = before?.state === 'failed' ? before.draft : this.current();
    if (!draft) {
      return;
    }

    if (draft === this.current()) {
      this.waiting.update((waiting) => waiting.slice(1));
      this.used.push(draft);
    }

    this.mark(product, draft, 'saving');
    try {
      const photo = await draft.ready();
      await this.menu.savePhoto(product, photo.id);
      this.mark(product, draft, 'saved');
    } catch (error: unknown) {
      this.mark(product, draft, 'failed');
      this.problem.set(`${product.name}: ${readProblem(error).message}`);
    }
  }

  private mark(product: AdminProduct, draft: PhotoDraft, state: Assigned['state']): void {
    this.assigned.update((assigned) => new Map(assigned).set(product.id, { draft, state }));
  }
}
