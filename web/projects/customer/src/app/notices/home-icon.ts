import { DOCUMENT, inject, Injectable } from '@angular/core';
import { OrderApi, OrderLink } from '../order/order-api';

/**
 * Prepara lo que el iPhone guarda al "Agregar a inicio": nombre, icono y a dónde entra. Se pone hasta que alguien pide
 * los pasos, porque lleva un código de un solo uso.
 */
@Injectable({ providedIn: 'root' })
export class HomeIcon {
  private readonly api = inject(OrderApi);
  private readonly document = inject(DOCUMENT);

  async prepare(link: OrderLink, storeName: string): Promise<void> {
    this.put('meta', { name: 'apple-mobile-web-app-title', content: storeName });

    // Sin el código el icono también sirve: solo que en el siguiente pedido hay que volver a tocar "Avísame".
    const code = await this.api.createInstallCode(link).catch(() => null);
    this.put('link', { rel: 'manifest', href: this.api.manifestUrl(link, code) });
  }

  private put(tag: 'link' | 'meta', attributes: Readonly<Record<string, string>>): void {
    const [[key, value]] = Object.entries(attributes);
    const element =
      this.document.head.querySelector(`${tag}[${key}="${value}"]`) ??
      this.document.head.appendChild(this.document.createElement(tag));
    for (const [name, content] of Object.entries(attributes)) {
      element.setAttribute(name, content);
    }
  }
}
