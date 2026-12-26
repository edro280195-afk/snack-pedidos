import { EXAMPLE_SHOP } from '../../testing/fake-shop';
import { groupsOf, priceOf } from './draft';
import { defaultChoice, isFull, readChoice, toggleOption } from './option-choice';

const [corn] = EXAMPLE_SHOP.catalog.products;
const groups = groupsOf(corn, EXAMPLE_SHOP.catalog);
const [size, extras] = groups;

describe('Opciones de un producto', () => {
  it('siguen el orden que puso el dueño', () => {
    expect(groups.map((group) => group.name)).toEqual(['Tamaño', 'Extras', 'Quitar']);
  });

  it('lo más común ya viene elegido', () => {
    expect(defaultChoice(groups)).toEqual(['@small']);
  });

  it('si nadie marcó una, toma la primera de las obligatorias', () => {
    const plain = groups.map((group) => ({
      ...group,
      options: group.options.map((option) => ({ ...option, isDefault: false })),
    }));
    expect(defaultChoice(plain)).toEqual(['@small']);
  });

  it('elegir otro tamaño quita el anterior', () => {
    expect(toggleOption(size, ['@small', '@cheese'], '@large')).toEqual(['@cheese', '@large']);
    expect(toggleOption(size, ['@small'], '@small')).toEqual(['@small']);
  });

  it('los extras se ponen y se quitan sin pasar del máximo', () => {
    expect(toggleOption(extras, ['@cheese'], '@cheese')).toEqual([]);
    const single = { ...extras, maxSelect: 1 };
    expect(isFull(single, ['@cheese'])).toBe(true);
    expect(toggleOption(single, ['@cheese'], '@cream')).toEqual(['@cheese']);
  });

  it('el precio suma lo elegido y las opciones salen en el orden del menú', () => {
    const options = readChoice(groups, ['@no-chili', '@cream', '@large']);
    expect(options.map((option) => option.name)).toEqual(['Grande', 'Crema', 'Chile']);
    expect(priceOf(corn, options)).toBe(80.5);
  });
});
