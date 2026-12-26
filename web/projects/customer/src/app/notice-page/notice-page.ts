import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Brand, Icon } from 'shared';

/** Página sin pedido: dice qué pasó y qué hacer. */
@Component({
  selector: 'app-notice-page',
  imports: [Brand, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './notice-page.css',
  templateUrl: './notice-page.html',
})
export class NoticePage {
  readonly heading = input.required<string>();
  readonly message = input.required<string>();
}
