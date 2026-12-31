import { exampleStore } from '../testing/example-store';
import { distanceKm, distanceText } from './distance';
import { listStore, openFirst, statusOf } from './store-status';

const NIGHT = Date.parse('2026-12-31T02:00:00Z'); // 8:00 p.m. en Monterrey
const TONIGHT = { opensAt: '2026-12-30T23:00:00Z', closesAt: '2026-12-31T07:00:00Z' };
const TOMORROW = { opensAt: '2026-12-31T23:00:00Z', closesAt: '2027-01-01T07:00:00Z' };

describe('Si una tienda está abierta', () => {
  it.each([
    [
      'en horario y con caja abierta',
      true,
      [TONIGHT, TOMORROW],
      true,
      'Abierto hasta la 1:00 a.m.',
    ],
    ['en horario pero sin abrir caja', false, [TONIGHT, TOMORROW], false, 'Todavía no abre'],
    ['fuera de horario', false, [TOMORROW], false, 'Abre mañana a las 5:00 p.m.'],
    ['con la caja olvidada abierta', true, [TOMORROW], false, 'Abre mañana a las 5:00 p.m.'],
    ['sin horario y con caja abierta', true, [], true, 'Abierto'],
    ['sin horario y sin caja', false, [], false, 'Cerrado'],
  ])('%s', (_, attending, upcoming, open, text) => {
    expect(statusOf(exampleStore({ attending, upcoming }), NIGHT)).toEqual({ open, text });
  });
});

describe('Orden de las cercanas', () => {
  it('primero las abiertas y luego la más cercana', () => {
    const here = { latitude: 25.6694, longitude: -100.3098 };
    const stores = [
      exampleStore({ slug: 'cerca', attending: false }),
      exampleStore({ slug: 'lejos', latitude: 25.75 }),
      exampleStore({ slug: 'junto', latitude: 25.67 }),
    ].map((store) => listStore({ store, matches: [] }, here, NIGHT));
    expect(openFirst(stores).map(({ store }) => store.slug)).toEqual(['junto', 'lejos', 'cerca']);
  });
});

describe('Distancia', () => {
  it('mide en línea recta', () => {
    // Del Zócalo al Ángel de la Independencia.
    const km = distanceKm(
      { latitude: 19.4326, longitude: -99.1332 },
      { latitude: 19.427, longitude: -99.1677 },
    );
    expect(km).toBeGreaterThan(3.6);
    expect(km).toBeLessThan(3.8);
  });

  it.each([
    [0.01, 'a 50 m'],
    [0.348, 'a 350 m'],
    [0.98, 'a 1 km'],
    [1.24, 'a 1.2 km'],
    [13.6, 'a 14 km'],
  ])('dice %d km como "%s"', (km, text) => {
    expect(distanceText(km)).toBe(text);
  });
});
