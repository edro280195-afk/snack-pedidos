import { DOCUMENT, inject, Injectable } from '@angular/core';
import { OrderApi, OrderLink } from '../order/order-api';

/**
 * Lo que el iPhone guarda al agregar la página a inicio. Ahí el icono no comparte nada con Safari, así que lleva el
 * pedido y un código de un solo uso que los une. En los demás teléfonos basta con el manifiesto fijo.
 */
@Injectable({ providedIn: 'root' })
export class HomeIcon {
  private readonly api = inject(OrderApi);
  private readonly document = inject(DOCUMENT);

  /** Gasta un código: se prepara hasta que alguien pide los pasos. */
  async prepare(link: OrderLink): Promise<void> {
    // Sin el código el icono también sirve: solo que en el siguiente pedido hay que volver a tocar "Avísame".
    const code = await this.api.createInstallCode(link).catch(() => null);

    // Entra ya completo: el navegador no hace caso de un manifiesto que se agrega vacío y se llena después.
    const manifest = this.document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = this.api.manifestUrl(link, code);
    this.document.head.querySelector('link[rel="manifest"]')?.remove();
    this.document.head.append(manifest);
  }
}
