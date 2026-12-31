import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMoney } from 'shared';
import { PriceTag } from '../menu/price-tag';
import { Explorer } from './explorer';
import { StoreCover } from './store-cover';
import { StoreFacts } from './store-facts';
import { StoreLogo } from './store-logo';
import { ListedStore } from './store-status';

/** Una tienda que está abierta: su portada, y encima lo que hace falta para decidir. Se toca completa. */
@Component({
  selector: 'app-store-tile',
  imports: [PriceTag, RouterLink, StoreCover, StoreFacts, StoreLogo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    a {
      display: flex;
      flex-direction: column;
      height: 100%;
      border-radius: 26px;
      color: inherit;
      text-align: left;
      text-decoration: none;
    }

    .cover {
      position: relative;
    }

    app-store-cover {
      border-radius: 26px 26px 0 0;
      aspect-ratio: 2;
    }

    app-price-tag {
      position: absolute;
      right: 14px;
      bottom: 8px;
    }

    /* Se encima en la portada, como el letrero de un puesto. */
    .about {
      display: grid;
      flex: 1;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 0 14px;
      align-content: start;
      padding: 12px 18px 20px;
    }

    app-store-logo {
      z-index: 1;
      grid-row: span 2;
      margin-top: -40px;
      box-shadow: 0 0 0 4px var(--blanco);
    }

    h3 {
      font-size: 25px;
      line-height: 1.1;
      overflow-wrap: anywhere;
    }

    app-store-facts {
      margin-top: 5px;
    }

    .matches {
      grid-column: 1 / -1;
      margin-top: 10px;
      font-weight: 700;
      line-height: 1.3;
      overflow-wrap: anywhere;
    }
  `,
  template: `
    <a
      class="key"
      [routerLink]="['/', listed().store.slug]"
      (click)="explorer.opened.set(listed().store.slug)"
    >
      <div class="cover">
        <app-store-cover
          [store]="listed().store"
          [style.view-transition-name]="
            explorer.opened() === listed().store.slug ? 'portada' : null
          "
        />
        @if (listed().store.fromPrice; as price) {
          <app-price-tag>Desde {{ money(price) }}</app-price-tag>
        }
      </div>
      <div class="about">
        <app-store-logo [store]="listed().store" [size]="72" />
        <h3>{{ listed().store.name }}</h3>
        <app-store-facts [listed]="listed()" [hidePrice]="true" />
        @if (listed().matches.length > 0) {
          <p class="matches">Tiene {{ listed().matches.join(', ') }}</p>
        }
      </div>
    </a>
  `,
})
export class StoreTile {
  readonly listed = input.required<ListedStore>();

  protected readonly explorer = inject(Explorer);
  protected readonly money = formatMoney;
}
