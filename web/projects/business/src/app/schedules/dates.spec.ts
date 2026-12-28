import { addDays, clockIn, longDate, weekDates, weekName } from './dates';

describe('Fechas de la semana', () => {
  it('nombra la semana aunque cruce de mes o de año', () => {
    expect(weekName('2026-12-21')).toBe('21 al 27 dic');
    expect(weekName('2026-12-28')).toBe('28 dic al 3 ene');
    expect(longDate('2026-12-26')).toBe('Sábado 26 dic');
  });

  it('suma días sin que los mueva el cambio de horario', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(weekDates('2027-03-08').at(-1)).toBe('2027-03-14');
  });

  it('lee la hora de la tienda', () => {
    expect(clockIn('America/Matamoros', '2026-12-27T07:32:41Z')).toBe('01:32');
    expect(clockIn('America/Matamoros', '2026-12-27T06:00:00Z')).toBe('00:00');
  });
});
