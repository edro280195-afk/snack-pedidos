import { readPrice } from './read-price';

describe('Leer un precio', () => {
  it.each([
    ['55', 55],
    ['$55.50', 55.5],
    [' 55,5 ', 55.5],
    ['1,250', 1250],
    ['$1,250.50', 1250.5],
    ['0', 0],
  ])('"%s"', (text, price) => {
    expect(readPrice(text)).toBe(price);
  });

  it.each(['', 'gratis', '5.5.5'])('"%s" no es un precio', (text) => {
    expect(readPrice(text)).toBeNaN();
  });
});
