import { Routes } from '@angular/router';
import { titled } from '../../page-title';
import { MenuStore } from './menu-store';

export const menuRoutes: Routes = [
  {
    path: '',
    // Las tres pantallas comparten el menú ya cargado.
    providers: [MenuStore],
    children: [
      {
        path: '',
        title: titled('Menú'),
        loadComponent: () => import('./menu-page').then((file) => file.MenuPage),
      },
      {
        path: 'opciones',
        title: titled('Opciones'),
        loadComponent: () => import('./options-page').then((file) => file.OptionsPage),
      },
      {
        path: 'fotos',
        title: titled('Fotos'),
        loadComponent: () => import('./photos-page').then((file) => file.PhotosPage),
      },
    ],
  },
];
