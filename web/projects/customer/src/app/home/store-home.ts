import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { StoreHours } from '../hours/store-hours';
import { NoticePage } from '../notice-page/notice-page';
import { lastOrder } from '../order/last-order';
import { OrderApi } from '../order/order-api';

/** Los códigos del icono sirven una vez, pero el icono siempre abre la misma dirección. */
const USED_CODE = 'enlace-usado';

/**
 * Lo que abre el icono guardado en inicio: el pedido más reciente de esta tienda. La primera vez se une con la página
 * que ya estaba abierta en Safari.
 */
@Component({
  selector: 'app-store-home',
  imports: [NoticePage, StoreHours],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .hours {
      width: 100%;
      max-width: 420px;
    }
  `,
  template: `
    @if (empty()) {
      <app-notice-page
        heading="Escanea el QR de tu pedido"
        message="Aquí verás cuánto falta y te avisaremos cuando esté listo."
      >
        <app-store-hours class="hours" [business]="business()" />
      </app-notice-page>
    }
  `,
})
export class StoreHome implements OnInit {
  readonly business = input.required<string>();

  /** Vienen en la dirección del icono. */
  readonly pedido = input<string>();
  readonly enlace = input<string>();

  private readonly api = inject(OrderApi);
  private readonly router = inject(Router);
  protected readonly empty = signal(false);

  ngOnInit(): void {
    void this.enter();
  }

  private async enter(): Promise<void> {
    await this.join();
    const token =
      (await this.api.latestOrder(this.business()).catch(() => null)) ??
      lastOrder(this.business()) ??
      this.pedido();
    if (token === undefined) {
      this.empty.set(true);
    } else {
      await this.router.navigate(['/', this.business(), 'p', token], { replaceUrl: true });
    }
  }

  private async join(): Promise<void> {
    const code = this.enlace();
    if (code === undefined || localStorage.getItem(USED_CODE) === code) {
      return;
    }

    try {
      await this.api.useInstallCode(this.business(), code);
      localStorage.setItem(USED_CODE, code);
    } catch {
      // Ya se usó o venció. El pedido abre igual y ahí mismo se pueden pedir los avisos.
    }
  }
}
