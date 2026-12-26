import { Routes } from '@angular/router';
import { APP_NAME } from 'shared';
import { NoticePage } from './notice-page/notice-page';

export const routes: Routes = [
  {
    path: '',
    title: APP_NAME,
    component: NoticePage,
    data: { heading: 'Escanea el QR de tu pedido', message: 'Está en la pantalla del mostrador.' },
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
