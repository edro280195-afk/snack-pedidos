import {
  describeClockRange,
  describeLength,
  describeOpenings,
  formatClock,
  minutesBetween,
} from './clock';

describe('Horas de reloj', () => {
  const read = (text: string): string => text.replace(/\s/g, ' ');

  it('se leen como las dice la gente', () => {
    expect(read(formatClock('17:30'))).toBe('5:30 p.m.');
    expect(read(formatClock('00:00'))).toBe('12:00 a.m.');
    expect(read(describeClockRange('17:00', '01:00'))).toBe('5:00 p.m. a 1:00 a.m.');
    expect(describeClockRange('08:00', '08:00')).toBe('24 horas');
    expect(describeOpenings([])).toBe('No abre');
    expect(
      read(
        describeOpenings([
          { opensAt: '09:00', closesAt: '13:00' },
          { opensAt: '17:00', closesAt: '23:00' },
        ]),
      ),
    ).toBe('9:00 a.m. a 1:00 p.m. y 5:00 p.m. a 11:00 p.m.');
  });

  it.each([
    ['17:00', '23:00', 360, '6 h'],
    ['17:00', '01:30', 510, '8 h 30 min, termina al día siguiente'],
    ['18:00', '00:00', 360, '6 h, hasta la medianoche'],
    ['00:00', '00:00', 1440, '24 horas'],
  ])('de %s a %s', (from, to, minutes, text) => {
    expect(minutesBetween(from, to)).toBe(minutes);
    expect(describeLength(from, to)).toBe(text);
  });
});
