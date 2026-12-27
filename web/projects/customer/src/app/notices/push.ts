import { inject, Injectable } from '@angular/core';
import { OrderApi, OrderLink } from '../order/order-api';

const WORKER = '/avisos.js';

export type PushAnswer = 'on' | 'denied';

/**
 * El permiso de avisos del navegador. Cada tienda registra el suyo, limitado a su dirección: por eso un aviso de una
 * nunca abre ni muestra nada de otra.
 */
@Injectable({ providedIn: 'root' })
export class Push {
  private readonly api = inject(OrderApi);

  /** Solo se llama desde un toque: pedir permiso al abrir la página hace que la gente diga que no. */
  async turnOn(link: OrderLink, storeKey: string): Promise<PushAnswer> {
    if ((await Notification.requestPermission()) !== 'granted') {
      return 'denied';
    }

    await navigator.serviceWorker.register(WORKER, { scope: scopeOf(link.business) });
    const { pushManager } = await navigator.serviceWorker.ready;
    const key = decodeKey(storeKey);
    const known = await pushManager.getSubscription();
    if (known !== null && !sameKey(known.options.applicationServerKey, key)) {
      await known.unsubscribe();
    }

    const subscription = await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    await this.api.subscribe(link, subscription.toJSON());
    return 'on';
  }

  async turnOff(link: OrderLink): Promise<void> {
    await this.api.unsubscribe(link);
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration(scopeOf(link.business));
      await (await registration?.pushManager.getSubscription())?.unsubscribe();
    }
  }
}

function scopeOf(business: string): string {
  return `/${business}/`;
}

function decodeKey(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0));
}

function sameKey(current: ArrayBuffer | null, key: Uint8Array): boolean {
  const bytes = new Uint8Array(current ?? new ArrayBuffer(0));
  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}
