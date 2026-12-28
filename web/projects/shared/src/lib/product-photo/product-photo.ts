import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { drawingFor, flavorOf } from './drawings';

/** Medidas que publica la API. */
export const PHOTO_WIDTHS = [160, 320, 640] as const;

/**
 * La foto de un producto. Llena el espacio que le den: si no dice cuánto mide de alto, es un cuadro. Mientras carga se
 * ve su color; si no tiene foto o no se pudo bajar, su dibujo. El nombre siempre va escrito junto, por eso la imagen no
 * lo repite.
 */
@Component({
  selector: 'al-product-photo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.drawn]': 'photo() === null',
    '[style.--flavor]': 'flavor()',
    '[style.background-color]': 'photo() === null ? null : color()',
  },
  styles: `
    :host {
      display: block;
      overflow: hidden;
      height: var(--photo-height, auto);
      aspect-ratio: var(--photo-ratio, 1);
      background: var(--agua-suave);
    }

    :host(.drawn) {
      background: radial-gradient(
        circle at 50% 36%,
        color-mix(in oklab, var(--flavor), white 58%) 24%,
        var(--flavor) 74%
      );
    }

    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .drawn {
      object-fit: contain;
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
      <img
        class="drawn"
        [src]="'arte/' + drawn() + '-480.webp'"
        [srcset]="'arte/' + drawn() + '-160.webp 160w, arte/' + drawn() + '-480.webp 480w'"
        [sizes]="sizes()"
        alt=""
        width="320"
        height="320"
      />
    }
  `,
})
export class ProductPhoto {
  /** Carpeta de las fotos del negocio. */
  readonly photosUrl = input.required<string>();
  readonly photoId = input.required<string | null>();
  readonly color = input<string | null>(null);

  /** Sin foto, el nombre decide el dibujo: es obligatorio para que un producto se vea igual en todas partes. */
  readonly name = input.required<string>();

  /** El de su categoría, por si su nombre no se parece a ninguno. */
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
  protected readonly drawn = computed(() => drawingFor(this.name(), this.drawing()));
  protected readonly flavor = computed(() => flavorOf(this.drawn()));
  protected readonly srcset = computed(() =>
    PHOTO_WIDTHS.map(
      (width) => `${this.photo() ?? ''}-${String(width)}.webp ${String(width)}w`,
    ).join(', '),
  );
}
