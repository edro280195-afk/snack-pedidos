import { Routes } from '@angular/router';
import { APP_NAME } from 'shared';
import { titled } from './page-title';
import {
  adminGuard,
  attendanceGuard,
  changePasswordGuard,
  counterGuard,
  insideGuard,
  kitchenGuard,
  ownerGuard,
  signInGuard,
  tvGuard,
  whoGuard,
} from './session/guards';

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
    path: 'asistencia',
    title: titled('Entrada y salida'),
    canActivate: [attendanceGuard],
    loadComponent: () =>
      import('./attendance/attendance-clock').then((file) => file.AttendanceClock),
  },
  {
    path: 'mostrador',
    canActivate: [counterGuard],
    loadChildren: () => import('./counter/counter.routes').then((file) => file.counterRoutes),
  },
  {
    path: 'cocina',
    title: titled('Cocina'),
    canActivate: [kitchenGuard],
    loadComponent: () => import('./kitchen/kitchen-page').then((file) => file.KitchenPage),
  },
  {
    path: 'tele',
    title: titled('Tele'),
    canActivate: [tvGuard],
    loadComponent: () => import('./tv/tv').then((file) => file.Tv),
  },
  {
    path: 'vincular',
    title: titled('Vincular'),
    canActivate: [ownerGuard],
    loadComponent: () => import('./access/link-device').then((file) => file.LinkDevice),
  },
  {
    path: 'empezar',
    canActivate: [ownerGuard],
    loadChildren: () => import('./guide/guide.routes').then((file) => file.guideRoutes),
  },
  {
    path: 'mi-cuenta',
    title: titled('Mi cuenta'),
    canActivate: [insideGuard],
    loadComponent: () => import('./account/account').then((file) => file.Account),
  },
  {
    path: 'administrar',
    canActivate: [adminGuard],
    loadComponent: () => import('./admin/admin-layout').then((file) => file.AdminLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'hoy' },
      {
        path: 'hoy',
        title: titled('Hoy'),
        loadComponent: () => import('./admin/today/today-page').then((file) => file.TodayPage),
      },
      {
        path: 'reportes',
        title: titled('Reportes'),
        loadComponent: () =>
          import('./admin/reports/reports-page').then((file) => file.ReportsPage),
      },
      {
        path: 'menu',
        loadChildren: () => import('./admin/menu/menu.routes').then((file) => file.menuRoutes),
      },
      {
        path: 'insumos',
        loadChildren: () =>
          import('./admin/supplies/supplies.routes').then((file) => file.suppliesRoutes),
      },
      {
        path: 'cortes',
        title: titled('Cortes'),
        loadComponent: () =>
          import('./admin/closings/closings-page').then((file) => file.ClosingsPage),
      },
      {
        path: 'cortes/:id',
        title: titled('Corte'),
        loadComponent: () =>
          import('./admin/closings/closing-page').then((file) => file.ClosingPage),
      },
      {
        path: 'personal',
        loadChildren: () => import('./admin/staff/staff.routes').then((file) => file.staffRoutes),
      },
      {
        path: 'horario',
        title: titled('Horario'),
        loadComponent: () => import('./admin/hours/hours-page').then((file) => file.HoursPage),
      },
      {
        path: 'pantallas',
        title: titled('Pantallas'),
        canActivate: [ownerGuard],
        loadComponent: () =>
          import('./admin/devices/devices-page').then((file) => file.DevicesPage),
      },
      {
        path: 'ajustes',
        title: titled('Ajustes'),
        canActivate: [ownerGuard],
        loadComponent: () =>
          import('./admin/settings/settings-page').then((file) => file.SettingsPage),
      },
      {
        path: 'ajustes/aparecer',
        title: titled('Aparecer en Antojo Listo'),
        canActivate: [ownerGuard],
        loadComponent: () =>
          import('./admin/storefront/storefront-page').then((file) => file.StorefrontPage),
      },
      {
        path: 'ajustes/plan',
        title: titled('Tu plan'),
        canActivate: [ownerGuard],
        loadComponent: () => import('./admin/plan/plan-page').then((file) => file.PlanPage),
      },
    ],
  },
  {
    path: 'plataforma',
    loadChildren: () => import('./platform/platform.routes').then((file) => file.platformRoutes),
  },
  { path: '**', redirectTo: '' },
];
