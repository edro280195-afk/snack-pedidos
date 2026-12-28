import { openingText } from './opening-text';

/** Sábado 26 de diciembre de 2026, 6 p.m. en Matamoros. */
const NOW = '2026-12-27T00:00:00Z';
const text = (opensAt: string, closesAt: string, now = NOW): string | undefined =>
  openingText([{ opensAt, closesAt }], 'America/Matamoros', Date.parse(now))?.replace(/\s/g, ' ');

describe('Qué dice el horario', () => {
  it.each([
    ['ya abrió', '2026-12-26T23:00:00Z', '2026-12-27T07:00:00Z', 'Abierto hasta la 1:00 a.m.'],
    [
      'cierra a las 11',
      '2026-12-26T23:00:00Z',
      '2026-12-27T05:00:00Z',
      'Abierto hasta las 11:00 p.m.',
    ],
    ['abre más tarde', '2026-12-27T01:00:00Z', '2026-12-27T07:00:00Z', 'Abre hoy a las 7:00 p.m.'],
    ['abre mañana', '2026-12-27T19:00:00Z', '2026-12-28T01:00:00Z', 'Abre mañana a la 1:00 p.m.'],
    [
      'abre en unos días',
      '2026-12-29T23:00:00Z',
      '2026-12-30T07:00:00Z',
      'Abre el martes a las 5:00 p.m.',
    ],
    [
      'abre en una semana',
      '2027-01-02T23:00:00Z',
      '2027-01-03T07:00:00Z',
      'Abre el próximo sábado a las 5:00 p.m.',
    ],
    ['no cierra', '2026-12-26T06:00:00Z', '2027-01-04T06:00:00Z', 'Abierto todo el día'],
  ])('%s', (_, opensAt, closesAt, expected) => {
    expect(text(opensAt, closesAt)).toBe(expected);
  });

  it('las 10, 11 y 12 llevan "las"', () => {
    expect(text('2026-12-26T23:00:00Z', '2026-12-27T06:00:00Z')).toBe(
      'Abierto hasta las 12:00 a.m.',
    );
  });

  it('cuando cierra, pasa a lo que sigue', () => {
    expect(text('2026-12-26T23:00:00Z', '2026-12-27T07:00:00Z', '2026-12-27T07:00:00Z')).toBe(
      undefined,
    );
  });
});
