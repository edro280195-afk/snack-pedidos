import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

/** Medidas que publica la API. */
export const PHOTO_WIDTHS = [160, 320, 640] as const;

/**
 * La foto de un producto en cuadro. Mientras carga se ve su color; si no tiene foto o no se pudo bajar, el dibujo de
 * su categoría. El nombre siempre va escrito junto, por eso la imagen no lo repite.
 */
@Component({
  selector: 'al-product-photo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.background-color]': 'color()' },
  styles: `
    :host {
      display: block;
      overflow: hidden;
      aspect-ratio: 1;
      background: var(--agua-suave);
    }

    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  `,
  template: `
    @if (photo(); as url) {
      <img
        [src]="url + '-320.webp'"
        [srcset]="srcset()"
        [sizes]="sizes()"
        alt=""
        width="320"
        height="320"
        loading="lazy"
        decoding="async"
        (error)="failed.set(true)"
      />
    } @else {
      <img [src]="'arte/' + drawing() + '.svg'" alt="" width="320" height="320" />
    }
  `,
})
export class ProductPhoto {
  /** Carpeta de las fotos del negocio. */
  readonly photosUrl = input.required<string>();
  readonly photoId = input.required<string | null>();
  readonly color = input<string | null>(null);
  readonly drawing = input.required<string>();

  /** Ancho en pantalla, para bajar la medida justa. */
  readonly sizes = input('180px');

  /** Si la foto se guardó en la tableta después de fallar, se vuelve a intentar desde ahí. */
  protected readonly failed = linkedSignal({
    source: () => `${this.photosUrl()}/${this.photoId() ?? ''}`,
    computation: () => false,
  });
  protected readonly photo = computed(() => {
    const id = this.photoId();
    return id === null || this.failed() ? null : `${this.photosUrl()}/${id}`;
  });
  protected readonly srcset = computed(() =>
    PHOTO_WIDTHS.map(
      (width) => `${this.photo() ?? ''}-${String(width)}.webp ${String(width)}w`,
    ).join(', '),
  );
}
