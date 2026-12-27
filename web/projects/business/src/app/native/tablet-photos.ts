import { signal } from '@angular/core';
import { PHOTO_WIDTHS } from 'shared';
import { PhotoShelf } from '../shop/photo-shelf';

/** Los archivos de la tableta. Separado para probarlo sin Android. */
export interface PhotoFiles {
  /** Prepara la carpeta y dice qué archivos tiene. */
  list(folder: string): Promise<readonly string[]>;
  /** Baja el archivo. Si se corta a la mitad, no queda nada con ese nombre. */
  download(url: string, folder: string, file: string): Promise<void>;
  remove(folder: string, file: string): Promise<void>;
  /** Dirección de la carpeta para mostrar sus fotos en pantalla. */
  address(folder: string): Promise<string>;
}

/** Lo que se necesita saber de la tienda para tener sus fotos. */
export interface ShopPhotos {
  readonly slug: string;
  readonly photosUrl: string;
  readonly photoIds: readonly string[];
}

/** Baja las fotos del menú para que se vean sin internet, y borra las que ya no se usan. */
export class TabletPhotos extends PhotoShelf {
  private readonly ready = signal<{ folder: string; photoIds: ReadonlySet<string> } | null>(null);
  private wanted: ShopPhotos | null = null;
  private working: Promise<void> | null = null;

  constructor(private readonly files: PhotoFiles) {
    super();
  }

  folderOf(photoId: string): string | null {
    const ready = this.ready();
    return ready?.photoIds.has(photoId) === true ? ready.folder : null;
  }

  /** Se puede llamar cuantas veces se quiera: solo baja lo que falta, y lo que no se pudo lo intenta la próxima vez. */
  keep(photos: ShopPhotos): Promise<void> {
    this.wanted = photos;
    this.working ??= this.work().finally(() => {
      this.working = null;
    });
    return this.working;
  }

  private async work(): Promise<void> {
    while (this.wanted !== null) {
      const photos = this.wanted;
      this.wanted = null;
      await this.fetchMissing(photos);
    }
  }

  private async fetchMissing({ slug, photosUrl, photoIds }: ShopPhotos): Promise<void> {
    const folder = `fotos/${slug}`;
    const present = new Set(await this.files.list(folder));
    const address = await this.files.address(folder);
    const isComplete = (id: string): boolean => filesOf(id).every((file) => present.has(file));
    const show = (): void => {
      this.ready.set({ folder: address, photoIds: new Set(photoIds.filter(isComplete)) });
    };
    show();

    const current = new Set(photoIds.flatMap(filesOf));
    for (const file of present) {
      if (!current.has(file)) {
        await this.files.remove(folder, file).catch(() => undefined);
      }
    }

    for (const id of photoIds.filter((one) => !isComplete(one))) {
      // Cambió el menú o la tienda: se empieza de nuevo con lo que se necesita ahora.
      if (this.wanted !== null) {
        return;
      }

      try {
        for (const file of filesOf(id).filter((one) => !present.has(one))) {
          await this.files.download(`${photosUrl}/${file}`, folder, file);
          present.add(file);
        }
      } catch {
        // Una foto que falla no detiene a las demás.
        continue;
      }

      show();
    }
  }
}

const filesOf = (photoId: string): string[] =>
  PHOTO_WIDTHS.map((width) => `${photoId}-${String(width)}.webp`);
