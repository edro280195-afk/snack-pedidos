import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from 'shared';
import { Explorer } from './explorer';
import { StoreCover } from './store-cover';
import { StoreFacts } from './store-facts';
import { ListedStore } from './store-status';

/** Una tienda en un renglón: las que abren más tarde y las del mapa. */
@Component({
  selector: 'app-store-row',
  imports: [Icon, RouterLink, StoreCover, StoreFacts],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }

    a {
      display: grid;
      grid-template-columns: 104px minmax(0, 1fr) auto;
      gap: 14px;
      align-items: center;
      padding: 8px 14px 8px 8px;
      border-radius: 22px;
      color: inherit;
      text-align: left;
      text-decoration: none;
    }

    app-store-cover {
      height: 104px;
      border-radius: 16px;
    }

    .closed app-store-cover {
      opacity: 0.6;
    }

    h3 {
      display: -webkit-box;
      overflow: hidden;
      margin-bottom: 3px;
      font-size: 20px;
      line-height: 1.12;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow-wrap: anywhere;
    }

    @container (max-width: 310px) {
      a {
        grid-template-columns: 76px minmax(0, 1fr);
        gap: 12px;
      }

      h3 {
        -webkit-line-clamp: 1;
      }

      a > al-icon {
        display: none;
      }
    }

    .matches {
      margin-top: 4px;
      font-weight: 700;
      line-height: 1.3;
      overflow-wrap: anywhere;
    }
  `,
  template: `
    <a
      class="key"
      [class.closed]="!listed().status.open"
      [routerLink]="['/', listed().store.slug]"
      (click)="explorer.opened.set(listed().store.slug)"
    >
      <app-store-cover
        sizes="104px"
        [single]="true"
        [store]="listed().store"
        [style.view-transition-name]="explorer.opened() === listed().store.slug ? 'portada' : null"
      />
      <div>
        <h3>{{ listed().store.name }}</h3>
        <app-store-facts [listed]="listed()" />
        @if (listed().matches.length > 0) {
          <p class="matches">Tiene {{ listed().matches.join(', ') }}</p>
        }
      </div>
      <al-icon name="next" [size]="20" />
    </a>
  `,
})
export class StoreRow {
  readonly listed = input.required<ListedStore>();
  protected readonly explorer = inject(Explorer);
}
