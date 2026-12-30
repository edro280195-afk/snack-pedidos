import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { ShopStore } from '../shop/shop-store';
import { Notices } from '../ui/notices';
import { ScanFrame } from './scan-frame';
import { ScanPhone } from './scan-phone';

/** Menos de esto nadie alcanza a verlo: es el segundo toque del botón que lo abrió. */
const UNSEEN_MS = 800;

/** Lo que se le enseña al cliente para que siga su pedido. El dinero y lo demás son del cajero y no salen aquí. */
@Component({
  selector: 'app-customer-pass',
  imports: [ScanFrame, ScanPhone],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './customer-pass.css',
  template: `
    <dialog #dialog aria-label="QR para el cliente" (cancel)="onCancel($event)">
      <div class="pass">
        <div class="code"><app-scan-frame [token]="token()" /></div>
        <div class="stub" tabindex="-1" autofocus>
          @if (name()) {
            <p class="name">{{ name() }}</p>
          }
          <p class="order">
            Pedido <span class="number">{{ number() }}</span>
          </p>
          @if (!shop.online()) {
            <p class="later">Se abre cuando vuelva el internet</p>
          }
        </div>
        <app-scan-phone [number]="number()" />
      </div>
      <button type="button" class="button next" (click)="close()">{{ closeLabel() }}</button>
    </dialog>
  `,
})
export class CustomerPass {
  readonly number = input.required<string>();
  readonly name = input.required<string>();
  readonly token = input.required<string>();
  readonly closeLabel = input('Siguiente pedido');
  readonly closed = output();

  protected readonly shop = inject(ShopStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly shownAt = performance.now();

  constructor() {
    // Un aviso reciente, como el cambio que hay que dar, es del cajero.
    inject(Notices).hide();
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
    });
  }

  protected close(): void {
    if (performance.now() - this.shownAt >= UNSEEN_MS) {
      this.closed.emit();
    }
  }

  protected onCancel(event: Event): void {
    event.preventDefault();
    this.close();
  }
}
