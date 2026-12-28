import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, inject, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  PreloadAllModules,
  provideRouter,
  withComponentInputBinding,
  withNavigationErrorHandler,
  withPreloading,
} from '@angular/router';
import { apiInterceptor } from './api/api.interceptor';
import { routes } from './app.routes';
import { ScreenLoader } from './ui/screen-loader';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([apiInterceptor])),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Todas las pantallas se bajan al entrar: si después se va el internet, ya están.
      withPreloading(PreloadAllModules),
      withNavigationErrorHandler((event) => void inject(ScreenLoader).recover(event)),
    ),
  ],
};
