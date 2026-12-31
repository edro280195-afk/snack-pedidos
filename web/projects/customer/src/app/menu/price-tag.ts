import { ChangeDetectionStrategy, Component } from '@angular/core';

/** El cartelito de precio de un puesto: amarillo y un poco chueco. Solo se lee. */
@Component({
  selector: 'app-price-tag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: inline-block;
      padding: 3px 11px 4px;
      border-radius: 7px;
      background: var(--elote);
      box-shadow: 0 2px 5px var(--sombra);
      color: var(--tinta);
      font: 400 20px/1.15 var(--font-display);
      white-space: nowrap;
      transform: rotate(-4deg);
    }
  `,
  template: '<ng-content />',
})
export class PriceTag {}
