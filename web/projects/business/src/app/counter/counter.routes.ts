import { Routes } from '@angular/router';
import { titled } from '../page-title';
import { CounterLayout } from './counter-layout';

export const counterRoutes: Routes = [
  {
    path: '',
    component: CounterLayout,
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: titled('Tomar pedido'),
        loadComponent: () => import('./sell/sell-page').then((file) => file.SellPage),
      },
      {
        path: 'abiertos',
        title: titled('Abiertos'),
        loadComponent: () =>
          import('./orders/open-orders-page').then((file) => file.OpenOrdersPage),
      },
      {
        path: 'caja',
        title: titled('Caja'),
        loadComponent: () => import('./cash/cash-page').then((file) => file.CashPage),
      },
      {
        path: 'corte',
        title: titled('Hacer corte'),
        loadComponent: () => import('./cash/closing-page').then((file) => file.ClosingPage),
      },
    ],
  },
];
