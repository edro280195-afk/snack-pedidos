import { ChangeDetectionStrategy, Component } from '@angular/core';
import { APP_NAME } from '../app-name';

@Component({
  selector: 'al-brand',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      font: 400 28px/1 var(--font-display);
    }

    img {
      display: block;
    }
  `,
  template: `
    <img src="favicon.svg" width="44" height="44" alt="" />
    <span>{{ name }}</span>
  `,
})
export class Brand {
  protected readonly name = APP_NAME;
}
