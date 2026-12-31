import { Routes } from '@angular/router';
import { APP_NAME } from 'shared';
import { ExplorePage } from './explore/explore-page';
import { StoreHome } from './home/store-home';
import { NoticePage } from './notice-page/notice-page';
import { OrderPage } from './order/order-page';
import { PrivacyPage } from './privacy/privacy-page';

export const routes: Routes = [
  { path: '', title: APP_NAME, component: ExplorePage },
  { path: 'privacidad', title: 'Aviso de privacidad', component: PrivacyPage },
  { path: ':business/p/:token', title: 'Tu pedido', component: OrderPage },
  {
    path: ':business/privacidad',
    title: 'Aviso de privacidad',
    component: PrivacyPage,
  },
  {
    path: ':business',
    title: APP_NAME,
    component: StoreHome,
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
