import { drawingFor, DRAWINGS, flavorOf } from './drawings';

describe('Dibujo según el nombre', () => {
  it.each([
    ['Tostitos preparados', 'tostitos'],
    ['Tostielote', 'tostielote'],
    ['Papas con todo', 'papas'],
    ['Elote en vaso', 'elote-en-vaso'],
    ['ESQUITE GRANDE', 'elote-en-vaso'],
    ['Elote entero', 'elote-entero'],
    ['Maruchan preparada', 'maruchan'],
    ['Mangonada', 'chamoyada'],
    ['Mango con crema', 'mango'],
    ['Agua de fresa', 'agua-fresca'],
    ['Café helado', 'frappe'],
  ])('%s', (name, drawing) => {
    expect(drawingFor(name, 'nachos')).toBe(drawing);
  });

  it.each(['Gomitas', 'Aguacate', ''])(
    'si "%s" no se parece a nada, el de su categoría',
    (name) => {
      expect(drawingFor(name, 'nachos')).toBe('nachos');
    },
  );

  it('cada dibujo tiene su fondo, y uno desconocido no lo deja vacío', () => {
    for (const drawing of Object.keys(DRAWINGS)) {
      expect(flavorOf(drawing)).toMatch(/^var\(--sabor-/);
    }

    expect(flavorOf('otro')).toBe('var(--agua-suave)');
  });
});
