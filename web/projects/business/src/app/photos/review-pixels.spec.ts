import { reviewPixels } from './review-pixels';

const SIDE = 40;

function picture(light: (x: number, y: number) => number): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let index = 0; index < SIDE * SIDE; index++) {
    pixels.fill(light(index % SIDE, Math.floor(index / SIDE)), index * 4, index * 4 + 3);
    pixels[index * 4 + 3] = 255;
  }

  return pixels;
}

describe('Revisión de una foto', () => {
  it('con bordes definidos y buena luz no dice nada', () => {
    expect(
      reviewPixels(
        picture((x) => (Math.floor(x / 5) % 2 === 0 ? 90 : 200)),
        SIDE,
      ),
    ).toBeNull();
  });

  it('avisa si salió oscura', () => {
    expect(
      reviewPixels(
        picture((x) => (x % 10 === 0 ? 90 : 20)),
        SIDE,
      ),
    ).toBe('dark');
  });

  it('de noche, con el antojo iluminado, no dice nada', () => {
    const lit = (at: number): boolean => at > 6 && at < 33;
    expect(
      reviewPixels(
        picture((x, y) => (lit(x) && lit(y) ? (x % 6 < 3 ? 90 : 170) : 4)),
        SIDE,
      ),
    ).toBeNull();
  });

  it('avisa si salió borrosa', () => {
    expect(
      reviewPixels(
        picture((x) => 120 + 60 * Math.sin(x / 8)),
        SIDE,
      ),
    ).toBe('blurry');
  });
});
