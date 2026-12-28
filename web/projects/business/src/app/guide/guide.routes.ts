import { Routes } from '@angular/router';
import { MenuStore } from '../admin/menu/menu-store';
import { titled } from '../page-title';
import { GUIDE_STEPS } from './guide-steps';
import type { MenuStep } from './menu-step';

const [business, menu, photos, staff, pin, screens] = GUIDE_STEPS;

export const guideRoutes: Routes = [
  {
    path: '',
    loadComponent: () => import('./guide-layout').then((file) => file.GuideLayout),
    // El menú y las fotos comparten lo ya cargado.
    providers: [MenuStore],
    children: [
      { path: '', pathMatch: 'full', redirectTo: business.path },
      {
        path: business.path,
        title: titled(business.title),
        loadComponent: () => import('./business-step').then((file) => file.BusinessStep),
      },
      {
        path: menu.path,
        title: titled(menu.title),
        canDeactivate: [(step: MenuStep) => step.canLeave()],
        loadComponent: () => import('./menu-step').then((file) => file.MenuStep),
      },
      {
        path: photos.path,
        title: titled(photos.title),
        data: { guided: true },
        loadComponent: () => import('../admin/menu/photos-page').then((file) => file.PhotosPage),
      },
      {
        path: staff.path,
        title: titled(staff.title),
        loadComponent: () => import('../admin/staff/staff-page').then((file) => file.StaffPage),
      },
      {
        path: pin.path,
        title: titled(pin.title),
        loadComponent: () => import('./pin-step').then((file) => file.PinStep),
      },
      {
        path: screens.path,
        title: titled(screens.title),
        loadComponent: () => import('./screens-step').then((file) => file.ScreensStep),
      },
    ],
  },
];
