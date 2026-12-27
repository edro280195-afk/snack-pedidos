import { Routes } from '@angular/router';
import { titled } from '../../page-title';
import { MenuStore } from '../menu/menu-store';
import { SuppliesStore } from './supplies-store';

export const suppliesRoutes: Routes = [
  {
    path: '',
    // Las cuatro pantallas comparten los insumos y el menú ya cargados.
    providers: [MenuStore, SuppliesStore],
    loadComponent: () => import('./supplies-layout').then((file) => file.SuppliesLayout),
    children: [
      {
        path: '',
        title: titled('Insumos'),
        loadComponent: () => import('./stock-page').then((file) => file.StockPage),
      },
      {
        path: 'cantidades',
        title: titled('Cantidades'),
        loadComponent: () => import('./recipes-page').then((file) => file.RecipesPage),
      },
      {
        path: 'compras',
        title: titled('Compras'),
        loadComponent: () => import('./buying-page').then((file) => file.BuyingPage),
      },
      {
        path: 'proveedores',
        title: titled('Proveedores'),
        loadComponent: () => import('./suppliers-page').then((file) => file.SuppliersPage),
      },
    ],
  },
];
