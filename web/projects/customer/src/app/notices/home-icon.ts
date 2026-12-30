import { DOCUMENT, inject, Injectable } from '@angular/core';
import { OrderApi, OrderLink } from '../order/order-api';

/** Lo que el teléfono guarda al agregar la tienda a inicio: nombre, icono y a dónde entra. */
@Injectable({ providedIn: 'root' })
export class HomeIcon {
  private readonly api = inject(OrderApi);
  private readonly document = inject(DOCUMENT);

  /** En iPhone lleva un código de un solo uso, así que se prepara hasta que alguien pide los pasos. */
  async prepare(link: OrderLink, storeName: string): Promise<void> {
    // Sin el código el icono también sirve: solo que en el siguiente pedido hay que volver a tocar "Avísame".
    this.describe(link, storeName, await this.api.createInstallCode(link).catch(() => null));
  }

  describe(link: OrderLink, storeName: string, code: string | null): void {
    this.put('meta', { name: 'apple-mobile-web-app-title', content: storeName });
    this.put('link', { rel: 'manifest', href: this.api.manifestUrl(link, code) });
  }

  /** Entra ya completa: Chrome no hace caso de un manifiesto que se agrega vacío y se llena después. */
  private put(tag: 'link' | 'meta', attributes: Readonly<Record<string, string>>): void {
    const element = this.document.createElement(tag);
    for (const [name, content] of Object.entries(attributes)) {
      element.setAttribute(name, content);
    }

    const [[key, value]] = Object.entries(attributes);
    this.document.head.querySelector(`${tag}[${key}="${value}"]`)?.remove();
    this.document.head.append(element);
  }
}
