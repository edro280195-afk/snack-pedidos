import { Routes } from '@angular/router';
import { APP_NAME } from 'shared';
import { Home } from './home/home';

export const routes: Routes = [
  { path: '', title: APP_NAME, component: Home },
  { path: '**', redirectTo: '' },
];
