import { Routes } from '@angular/router';
import { titled } from '../../page-title';
import { peopleGuard } from '../../session/guards';

export const staffRoutes: Routes = [
  {
    path: '',
    loadComponent: () => import('./staff-layout').then((file) => file.StaffLayout),
    children: [
      {
        path: '',
        title: titled('Personal'),
        canActivate: [peopleGuard],
        loadComponent: () => import('./staff-page').then((file) => file.StaffPage),
      },
      {
        path: 'turnos',
        title: titled('Turnos'),
        loadComponent: () => import('./shifts-page').then((file) => file.ShiftsPage),
      },
      {
        path: 'asistencias',
        title: titled('Asistencias'),
        loadComponent: () => import('./attendance-page').then((file) => file.AttendancePage),
      },
    ],
  },
];
