import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { formatPhone, Icon } from 'shared';

/** El teléfono de quien pidió desde la app, grande para marcarlo desde otro aparato si la tableta no hace llamadas. */
@Component({
  selector: 'app-customer-phone',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
    }

    a {
      display: flex;
      gap: 14px;
      align-items: center;
      min-height: 66px;
      padding: 10px 18px;
      border-radius: var(--radius-m);
      color: var(--tinta);
      text-decoration: none;
    }

    strong {
      flex: 1;
      font: 400 28px/1 var(--font-display);
      white-space: nowrap;
    }

    span {
      font-weight: 700;
    }
  `,
  template: `
    <a class="key" [href]="'tel:' + phone()">
      <al-icon name="phone" [size]="28" /> <strong>{{ written() }}</strong> <span>Llamar</span>
    </a>
  `,
})
export class CustomerPhone {
  readonly phone = input.required<string>();
  protected readonly written = computed(() => formatPhone(this.phone()));
}
