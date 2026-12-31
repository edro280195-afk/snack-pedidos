import { ArtTile } from '../menu/art-tiles';

/** Los antojos con los que se filtran las tiendas. Los nombres y el orden los pone la API. */
const CRAVINGS: Readonly<Record<string, Omit<ArtTile, 'id'>>> = {
  elotes: { name: 'Elotes', drawing: 'elote-en-vaso' },
  papas: { name: 'Papas', drawing: 'papas' },
  nachos: { name: 'Nachos', drawing: 'nachos' },
  maruchan: { name: 'Maruchan', drawing: 'maruchan' },
  fresas: { name: 'Postres', drawing: 'fresas' },
  fruta: { name: 'Fruta', drawing: 'mango' },
  raspados: { name: 'Raspados', drawing: 'chamoyada' },
  bebidas: { name: 'Bebidas', drawing: 'agua-fresca' },
};

/** Uno que esta versión de la app todavía no conoce no se enseña. */
export const cravingTiles = (ids: readonly string[]): readonly ArtTile[] =>
  ids.filter((id) => id in CRAVINGS).map((id) => ({ id, ...CRAVINGS[id] }));
