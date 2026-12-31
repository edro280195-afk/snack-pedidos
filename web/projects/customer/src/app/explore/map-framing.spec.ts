import { frameAround } from './map-framing';

const HERE = { latitude: 26.07, longitude: -98.29 };

describe('Hacia dónde abre el mapa', () => {
  it('con las tiendas a unos pasos se acerca a leer las calles', () => {
    expect(frameAround(HERE, [])).toEqual({ center: HERE, zoom: 14 });
    expect(frameAround(HERE, [{ latitude: 26.071, longitude: -98.291 }]).zoom).toBe(14);
  });

  it('se aleja hasta que quepa la más lejana, con la persona en medio', () => {
    const near = { latitude: 26.08, longitude: -98.28 };
    const { center, zoom } = frameAround(HERE, [near, { latitude: 26.09, longitude: -98.12 }]);
    expect(center).toEqual(HERE);
    expect(zoom).toBeGreaterThan(8.8);
    expect(zoom).toBeLessThan(9);
  });
});
