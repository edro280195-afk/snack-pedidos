import { move } from './move';

describe('Mover en una lista', () => {
  it('cambia de lugar sin tocar la original', () => {
    const list = ['a', 'b', 'c'];

    expect(move(list, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(move(list, 2, 1)).toEqual(['a', 'c', 'b']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('fuera de la lista no hace nada', () => {
    expect(move(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(move(['a', 'b'], 1, 2)).toEqual(['a', 'b']);
  });
});
