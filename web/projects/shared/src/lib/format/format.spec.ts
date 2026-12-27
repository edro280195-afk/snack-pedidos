import { formatDateTime, formatMoney, formatTime, monthName, weekdayName } from './format';

describe('Cómo se escriben cantidades y fechas', () => {
  it.each([
    [0, '$0'],
    [1250, '$1,250'],
    [20.5, '$20.50'],
    [-35, '−$35'],
    [1234567.05, '$1,234,567.05'],
  ])('%d se escribe %s', (amount, expected) => {
    expect(formatMoney(amount)).toBe(expected);
  });

  it('la hora es la de la tienda, no la de quien consulta', () => {
    const at = '2026-12-27T02:05:00Z';

    expect(formatTime(at, 'America/Matamoros').replace(/\s/g, ' ')).toBe('8:05 p.m.');
    expect(formatTime(at, 'America/Tijuana').replace(/\s/g, ' ')).toBe('6:05 p.m.');
  });

  it('lo de otro día lleva su fecha, también en la hora de la tienda', () => {
    const at = '2026-12-27T02:05:00Z';

    expect(formatDateTime(at, 'America/Matamoros').replace(/\s/g, ' ')).toBe('26 dic, 8:05 p.m.');
  });

  it('el mes y el día no se recorren por la zona horaria', () => {
    expect(monthName('2026-12')).toBe('Diciembre 2026');
    expect(monthName('2027-01')).toBe('Enero 2027');
    expect(weekdayName('2026-12-26')).toBe('Sábado');
  });
});
