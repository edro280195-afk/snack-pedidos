import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Se ve en todo momento mientras se practica, para que nadie confunda la práctica con una venta. */
@Component({
  selector: 'app-practice-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
    }

    p {
      padding: 5px 16px;
      background: var(--elote);
      color: var(--tinta);
      text-align: center;
    }

    @media (max-width: 599px) {
      p {
        padding: 5px 8px;
        font-size: 15px;
      }
    }
  `,
  template: `
    @if (practicing()) {
      <p><strong>Práctica.</strong> Lo que hagas aquí no cuenta.</p>
    }
  `,
})
export class PracticeStrip {
  readonly practicing = input.required<boolean>();
}
