import { Routes } from '@angular/router';
import { titled } from '../page-title';
import { CheckoutPage, hasOrder } from './checkout/checkout-page';
import { CounterLayout } from './counter-layout';
import { SellPage } from './sell/sell-page';

export const counterRoutes: Routes = [
  {
    // Sin internet, Cocina no recibe lo que se vende aquí: se ve en esta misma tableta.
    path: 'cocina',
    title: titled('Cocina'),
    data: { atCounter: true },
    loadComponent: () => import('../kitchen/kitchen-page').then((file) => file.KitchenPage),
  },
  {
    path: '',
    component: CounterLayout,
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: titled('Tomar pedido'),
        component: SellPage,
      },
      {
        path: 'cobrar',
        title: titled('Cobrar'),
        canActivate: [hasOrder],
        component: CheckoutPage,
      },
      {
        path: 'abiertos',
        title: titled('Abiertos'),
        loadComponent: () =>
          import('./orders/open-orders-page').then((file) => file.OpenOrdersPage),
      },
      {
        path: 'editar/:id',
        title: titled('Editar pedido'),
        loadComponent: () => import('./edit/edit-page').then((file) => file.EditPage),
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
