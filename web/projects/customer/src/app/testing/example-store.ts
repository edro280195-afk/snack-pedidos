import { StoreCard, StoreList, StorePageData } from '../explore/store.types';
import { EXAMPLE_MENU } from './customer-host';

/** Una tienda abierta en el centro de Monterrey, de 5:00 p.m. a 1:00 a.m. */
export const exampleStore = (changes: Partial<StoreCard> = {}): StoreCard => ({
  slug: 'elotes-luna',
  name: 'Elotes Luna',
  logoId: null,
  photosUrl: 'https://fotos.ejemplo.test',
  address: 'Hidalgo 120, Centro',
  state: 'Nuevo León',
  city: 'Monterrey',
  latitude: 25.6694,
  longitude: -100.3098,
  timezone: 'America/Monterrey',
  attending: true,
  upcoming: [],
  highlights: [{ name: 'Elote en vaso', photoId: null, photoColor: null, artKey: 'elote' }],
  coverId: null,
  fromPrice: 25,
  takesOrders: false,
  ...changes,
});

/** Lo que contesta la API al buscar. */
export const exampleList = (
  stores: readonly StoreCard[],
  changes: Partial<StoreList> = {},
): StoreList => ({
  stores: stores.map((store) => ({ store, matches: [] })),
  total: stores.length,
  inZone: stores.length,
  city: stores.at(0)?.city ?? null,
  cravings: ['elotes', 'papas'],
  ...changes,
});

export const exampleStorePage = (changes: Partial<StorePageData> = {}): StorePageData => ({
  store: exampleStore(),
  phone: '8112345678',
  receiving: false,
  menu: EXAMPLE_MENU,
  ...changes,
});
