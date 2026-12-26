import { suggestUsername } from './suggest-username';
import { timeAgo } from './time-ago';

describe('suggestUsername', () => {
  it.each([
    ['Lupita Reyes', 'elotes-luna', 'lupita.elotesluna'],
    ['  Ángel  ', 'snacks-sol', 'angel.snackssol'],
    ['Íñigo Peña', 'x-1', 'inigo.x1'],
    ['', 'elotes-luna', ''],
    ['¡!', 'elotes-luna', ''],
  ])('%s en %s → %s', (name, slug, expected) => {
    expect(suggestUsername(name, slug)).toBe(expected);
  });
});

describe('timeAgo', () => {
  const now = Date.parse('2027-01-10T12:00:00Z');

  it.each([
    [null, 'Sin señal todavía'],
    ['2027-01-10T11:59:30Z', 'Conectada'],
    ['2027-01-10T11:50:00Z', 'Señal hace 10 min'],
    ['2027-01-10T07:00:00Z', 'Señal hace 5 h'],
    ['2027-01-07T12:00:00Z', 'Señal hace 3 d'],
  ])('%s → %s', (instant, expected) => {
    expect(timeAgo(instant, now)).toBe(expected);
  });
});
