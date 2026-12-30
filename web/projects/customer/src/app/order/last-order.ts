const LAST = 'ultimo-pedido:';

/** El último pedido que se vio en este celular, por tienda. No sale de aquí: solo le dice al icono qué abrir. */
export function rememberOrder(business: string, token: string): void {
  localStorage.setItem(LAST + business, token);
}

export function lastOrder(business: string): string | null {
  return localStorage.getItem(LAST + business);
}
