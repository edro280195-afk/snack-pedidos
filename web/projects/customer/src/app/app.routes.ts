import { Routes } from '@angular/router';
import { APP_NAME } from 'shared';
import { NoticePage } from './notice-page/notice-page';
import { OrderPage } from './order/order-page';

export const routes: Routes = [
  {
    path: '',
    title: APP_NAME,
    component: NoticePage,
    data: { heading: 'Escanea el QR de tu pedido', message: 'Está en la pantalla del mostrador.' },
  },
  { path: ':business/p/:token', title: 'Tu pedido', component: OrderPage },
  {
    path: ':business/privacidad',
    title: 'Aviso de privacidad',
    loadComponent: () => import('./privacy/privacy-page').then((file) => file.PrivacyPage),
  },
  {
    path: ':business',
    title: APP_NAME,
    loadComponent: () => import('./home/store-home').then((file) => file.StoreHome),
  },
  {
    path: '**',
    title: APP_NAME,
    component: NoticePage,
    data: {
      heading: 'No encontramos esta página',
      message: 'Escanea otra vez el QR de tu pedido.',
    },
  },
];
