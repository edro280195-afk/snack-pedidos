import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { flavorOf } from 'shared';

export interface ArtTile {
  readonly id: string;
  readonly name: string;
  readonly drawing: string;
}

/**
 * Antojos o categorías con su dibujo. Bajan de renglón: ninguna queda escondida a un lado. Los antojos van en cuadros;
 * las categorías, que llevan a su parte del menú y las nombra cada negocio, en fichas del largo de su nombre.
 */
@Component({
  selector: 'app-art-tiles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.chips]': '!toggles()' },
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(74px, 1fr));
      gap: 14px 10px;
    }

    button {
      --lift: 3px;

      display: grid;
      justify-items: center;
      gap: 6px;
      padding: 7px 4px 9px;
      border-radius: 18px;
      font-size: 15px;
      font-weight: 700;
      line-height: 1.15;
      overflow-wrap: anywhere;
    }

    /* El dibujo se asoma de su círculo: se antoja más que encerrado. */
    span {
      display: grid;
      place-items: end center;
      width: min(100%, 62px);
      aspect-ratio: 1;
      border-radius: 50%;
      background: radial-gradient(
        circle at 50% 32%,
        color-mix(in oklab, var(--flavor), white 55%) 20%,
        var(--flavor) 76%
      );
    }

    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    @media (min-width: 700px) {
      :host {
        grid-template-columns: repeat(auto-fill, minmax(82px, 1fr));
      }
    }

    @media (min-width: 1000px) {
      :host {
        grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
      }

      button {
        gap: 8px;
        padding: 10px 8px 12px;
        font-size: 17px;
      }

      span {
        width: 78px;
      }
    }

    :host(.chips) {
      display: flex;
      flex-wrap: wrap;
      gap: 12px 10px;
    }

    :host(.chips) button {
      grid-template-columns: auto minmax(0, 1fr);
      gap: 8px;
      align-items: center;
      padding: 5px 14px 5px 6px;
      border-radius: 999px;
      font-size: 16px;
      text-align: left;
    }

    :host(.chips) span {
      width: 40px;
    }
  `,
  template: `
    @for (tile of tiles(); track tile.id) {
      <button
        type="button"
        class="key"
        [attr.aria-pressed]="toggles() ? tile.id === chosen() : null"
        (click)="picked.emit(tile.id)"
      >
        <span [style.--flavor]="flavorOf(tile.drawing)">
          <img
            alt=""
            width="78"
            height="78"
            [src]="'arte/' + tile.drawing + '-160.webp'"
            [srcset]="
              'arte/' + tile.drawing + '-160.webp 160w, arte/' + tile.drawing + '-480.webp 480w'
            "
            sizes="78px"
          />
        </span>
        {{ tile.name }}
      </button>
    }
  `,
})
export class ArtTiles {
  readonly tiles = input.required<readonly ArtTile[]>();

  /** Si al tocar una se queda elegida, o solo lleva a algún lado. */
  readonly toggles = input(false);
  readonly chosen = input<string | null>(null);
  readonly picked = output<string>();
  protected readonly flavorOf = flavorOf;
}
