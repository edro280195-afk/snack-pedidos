import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { drawingFor, ProductPhoto } from 'shared';
import { toneOf } from './store-tone';
import { StoreCard } from './store.types';

/**
 * La portada de una tienda. Si su dueño puso una foto, esa. Si no, las fotos de sus antojos; y si tampoco tiene, sus
 * dibujos acomodados en una vitrina. Llena el espacio que le den.
 */
@Component({
  selector: 'app-store-cover',
  imports: [ProductPhoto],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[style.--tone]': 'tone()' },
  styles: `
    :host {
      display: block;
      overflow: hidden;
      background: var(--tone);
    }

    .photo {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .mosaic {
      --photo-height: 100%;
      --photo-ratio: auto;

      display: grid;
      height: 100%;
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      grid-template-rows: repeat(2, minmax(0, 1fr));
      gap: 3px;
    }

    al-product-photo {
      grid-row: span 2;
      min-height: 0;
    }

    /* Una grande y dos chicas a su lado. */
    .three {
      grid-template-columns: 2fr 1fr;
    }

    .three al-product-photo:not(:first-child) {
      grid-row: span 1;
    }

    /* El entrepaño y la luz que cae de arriba. */
    .shelf {
      display: flex;
      align-items: flex-end;
      justify-content: center;
      height: 100%;
      padding: 3% 4% 4.5%;
      background:
        radial-gradient(ellipse at 50% 20%, rgb(255 255 255 / 78%), rgb(255 255 255 / 0%) 62%),
        linear-gradient(
          transparent 80%,
          color-mix(in oklab, var(--tone), var(--tinta) 9%) 80%,
          color-mix(in oklab, var(--tone), var(--tinta) 3%)
        );
    }

    .shelf img {
      order: 1;
      min-width: 0;
      height: 74%;
      margin: 0 -2%;
      object-fit: contain;
      object-position: bottom;
      aspect-ratio: 1;
    }

    .shelf img:first-child {
      z-index: 1;
      order: 2;
      height: 100%;
    }

    .shelf img:nth-child(3) {
      order: 3;
    }
  `,
  template: `
    @if (cover(); as url) {
      <img
        class="photo"
        alt=""
        [src]="url + '-640.webp'"
        [srcset]="url + '-640.webp 640w, ' + url + '-1280.webp 1280w'"
        [sizes]="sizes()"
        width="640"
        height="360"
        decoding="async"
        (error)="failed.set(true)"
      />
    } @else if (photos().length > 0) {
      <div class="mosaic" [class.three]="photos().length === 3" [style.--columns]="photos().length">
        @for (item of photos(); track item.photoId) {
          <al-product-photo
            sizes="(max-width: 700px) 66vw, 420px"
            [photosUrl]="store().photosUrl"
            [photoId]="item.photoId"
            [color]="item.photoColor"
            [drawing]="item.artKey"
            [name]="item.name"
          />
        }
      </div>
    } @else {
      <div class="shelf">
        @for (drawing of drawings(); track drawing) {
          <img alt="" width="480" height="480" [src]="'arte/' + drawing + '-480.webp'" />
        }
      </div>
    }
  `,
})
export class StoreCover {
  readonly store = input.required<StoreCard>();

  /** Ancho en pantalla, para bajar la medida justa. */
  readonly sizes = input('(max-width: 700px) 100vw, 420px');

  /** Con poco espacio, un solo antojo se ve mejor que tres chiquitos. */
  readonly single = input(false);

  protected readonly failed = linkedSignal({
    source: () => this.store().coverId,
    computation: () => false,
  });
  protected readonly cover = computed(() => {
    const { coverId, photosUrl } = this.store();
    return coverId === null || this.failed() ? null : `${photosUrl}/${coverId}-wide`;
  });
  protected readonly photos = computed(() =>
    this.store()
      .highlights.filter(({ photoId }) => photoId !== null)
      .slice(0, this.single() ? 1 : undefined),
  );
  protected readonly drawings = computed(() =>
    [...new Set(this.store().highlights.map(({ name, artKey }) => drawingFor(name, artKey)))].slice(
      0,
      this.single() ? 1 : undefined,
    ),
  );
  protected readonly tone = computed(() => toneOf(this.store().slug));
}
