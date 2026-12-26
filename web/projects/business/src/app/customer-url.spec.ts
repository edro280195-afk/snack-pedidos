import { newPublicToken, orderLink } from './customer-url';

describe('Enlace del cliente', () => {
  it('lleva el negocio y una clave con el formato que pide la API', () => {
    const tokens = Array.from({ length: 200 }, newPublicToken);

    expect(tokens.every((token) => /^[A-Za-z0-9_-]{22}$/.test(token))).toBe(true);
    expect(new Set(tokens).size).toBe(tokens.length);
    expect(orderLink('https://pedido.ejemplo.test', 'elotes-luna', 'clave')).toBe(
      'https://pedido.ejemplo.test/elotes-luna/p/clave',
    );
  });
});
