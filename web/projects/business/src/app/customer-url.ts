import { InjectionToken } from '@angular/core';

/** La define la compilación, igual que la de la API. */
declare const CUSTOMER_URL: string;

export const CUSTOMER_PAGE_URL = new InjectionToken<string>('Dirección de la página del cliente', {
  factory: () => CUSTOMER_URL,
});

/** El enlace del QR. Lleva el negocio y un número al azar que nadie puede adivinar. */
export function orderLink(pageUrl: string, slug: string, publicToken: string): string {
  return `${pageUrl}/${slug}/p/${publicToken}`;
}

/** Lo contrario: de qué negocio y de qué pedido es el enlace que se escaneó. Nulo si es cualquier otro QR. */
export function readOrderLink(
  text: string,
): { readonly slug: string; readonly publicToken: string } | null {
  const [, slug, publicToken] =
    /^https?:\/\/[^/\s]+\/([\w-]+)\/p\/([\w-]+)\/?(?:[?#].*)?$/i.exec(text.trim()) ?? [];
  return slug && publicToken ? { slug, publicToken } : null;
}

/** 128 bits al azar, escritos para una dirección. Es el formato que pide la API. */
export function newPublicToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}
