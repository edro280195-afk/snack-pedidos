import { Routes } from '@angular/router';
import { titled } from '../page-title';
import { BusinessesStore } from './businesses-store';
import { browserGuard, platformGuard, platformPasswordGuard } from './platform-session';

export const platformRoutes: Routes = [
  {
    path: '',
    canActivate: [browserGuard],
    children: [
      {
        path: 'entrar',
        title: titled('Plataforma'),
        loadComponent: () => import('./platform-sign-in').then((file) => file.PlatformSignIn),
      },
      {
        path: 'contrasena',
        title: titled('Tu contraseña'),
        canActivate: [platformPasswordGuard],
        loadComponent: () => import('./platform-password').then((file) => file.PlatformPassword),
      },
      {
        path: '',
        canActivate: [platformGuard],
        providers: [BusinessesStore],
        loadComponent: () => import('./platform-layout').then((file) => file.PlatformLayout),
        children: [
          {
            path: '',
            pathMatch: 'full',
            title: titled('Negocios'),
            loadComponent: () => import('./businesses-page').then((file) => file.BusinessesPage),
          },
          {
            path: ':id',
            title: titled('Negocio'),
            loadComponent: () => import('./business-page').then((file) => file.BusinessPage),
          },
        ],
      },
    ],
  },
];
