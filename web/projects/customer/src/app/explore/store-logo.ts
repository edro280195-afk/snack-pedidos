import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { toneOf } from './store-tone';
import { StoreCard } from './store.types';

/** El logo de la tienda. Si no ha puesto uno, o no baja, su inicial. */
@Component({
  selector: 'app-store-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.font-size.px]': 'size() * 0.46',
    '[style.--tone]': 'tone()',
    'aria-hidden': 'true',
  },
  styles: `
    :host {
      display: grid;
      place-items: center;
      flex: none;
      overflow: hidden;
      border-radius: 28%;
      background: color-mix(in oklab, var(--tone), var(--tinta) 6%);
      font-family: var(--font-display);
      line-height: 1;
    }

    img {
      display: block;
      width: 100%;
      height: 100%;
      background: var(--blanco);
      object-fit: contain;
    }
  `,
  template: `
    @if (logo(); as url) {
      <img alt="" [src]="url" [width]="size()" [height]="size()" (error)="failed.set(true)" />
    } @else {
      {{ store().name.charAt(0).toUpperCase() }}
    }
  `,
})
export class StoreLogo {
  readonly store = input.required<StoreCard>();
  readonly size = input.required<number>();

  protected readonly tone = computed(() => toneOf(this.store().slug));
  protected readonly failed = linkedSignal({
    source: () => this.store().logoId,
    computation: () => false,
  });
  protected readonly logo = computed(() => {
    const { logoId, photosUrl } = this.store();
    return logoId === null || this.failed() ? null : `${photosUrl}/${logoId}-320.webp`;
  });
}
