import { Routes } from '@angular/router';
import { APP_NAME } from 'shared';
import {
  changePasswordGuard,
  insideGuard,
  ownerGuard,
  signInGuard,
  tvGuard,
  whoGuard,
} from './session/guards';

const titled = (name: string): string => `${name} · ${APP_NAME}`;

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: APP_NAME,
    canActivate: [insideGuard],
    loadComponent: () => import('./home/home').then((file) => file.Home),
  },
  {
    path: 'entrar',
    title: titled('Entrar'),
    canActivate: [signInGuard],
    loadComponent: () => import('./access/sign-in').then((file) => file.SignIn),
  },
  {
    path: 'cambiar-contrasena',
    title: titled('Crea tu contraseña'),
    canActivate: [changePasswordGuard],
    loadComponent: () => import('./access/change-password').then((file) => file.ChangePassword),
  },
  {
    path: 'restablecer',
    title: titled('Crea tu contraseña'),
    loadComponent: () => import('./access/reset-password').then((file) => file.ResetPassword),
  },
  {
    path: 'quien',
    title: titled('¿Quién eres?'),
    canActivate: [whoGuard],
    loadComponent: () => import('./access/who').then((file) => file.Who),
  },
  {
    path: 'tele',
    title: titled('Tele'),
    canActivate: [tvGuard],
    loadComponent: () => import('./access/tv').then((file) => file.Tv),
  },
  {
    path: 'vincular',
    title: titled('Vincular'),
    canActivate: [ownerGuard],
    loadComponent: () => import('./access/link-device').then((file) => file.LinkDevice),
  },
  {
    path: 'mi-cuenta',
    title: titled('Mi cuenta'),
    canActivate: [insideGuard],
    loadComponent: () => import('./account/account').then((file) => file.Account),
  },
  {
    path: 'administrar',
    canActivate: [ownerGuard],
    loadComponent: () => import('./admin/admin-layout').then((file) => file.AdminLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'personal' },
      {
        path: 'personal',
        title: titled('Personal'),
        loadComponent: () => import('./admin/staff/staff-page').then((file) => file.StaffPage),
      },
      {
        path: 'pantallas',
        title: titled('Pantallas'),
        loadComponent: () =>
          import('./admin/devices/devices-page').then((file) => file.DevicesPage),
      },
      {
        path: 'ajustes',
        title: titled('Ajustes'),
        loadComponent: () =>
          import('./admin/settings/settings-page').then((file) => file.SettingsPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
