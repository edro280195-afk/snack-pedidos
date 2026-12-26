import { pressKey, readAmount } from './amount-text';

const type = (keys: string): string => Array.from(keys).reduce(pressKey, '');

describe('Teclado de cantidades', () => {
  const cases: readonly (readonly [string, string, number | null])[] = [
    ['', '', null],
    ['185', '185', 185],
    ['12.5', '12.5', 12.5],
    ['12.505', '12.50', 12.5],
    ['.5', '0.5', 0.5],
    ['1..5', '1.5', 1.5],
    ['007', '7', 7],
    ['12345678', '123456', 123456],
  ];

  it.each(cases)('"%s" queda en "%s"', (keys, text, amount) => {
    expect(type(keys)).toBe(text);
    expect(readAmount(type(keys))).toBe(amount);
  });
});
