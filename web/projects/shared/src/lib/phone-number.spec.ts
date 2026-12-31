import { formatPhone, readPhone } from './phone-number';

describe('Teléfono', () => {
  const cases: readonly (readonly [string, string | null])[] = [
    ['899 123 4567', '8991234567'],
    ['+52 (899) 123-4567', '8991234567'],
    ['5218991234567', '8991234567'],
    ['5512345678', '5512345678'],
    ['5212345678', '5212345678'],
    ['899123456', null],
    ['89912345678', null],
    ['1234567890', null],
    ['9999999999', null],
    ['', null],
  ];
  it.each(cases)('"%s" se lee como %s', (text, expected) => {
    expect(readPhone(text)).toBe(expected);
  });

  it('se separa como se dice', () => {
    expect(formatPhone('8991234567')).toBe('899 123 4567');
    expect(formatPhone('5512345678')).toBe('55 1234 5678');
  });
});
