import { ApplicationConfig } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { feelTouches } from 'shared';
import { App } from './app/app';
import { appConfig } from './app/app.config';

/** La pone Android antes de que cargue la página. En un navegador no existe. */
const { Capacitor } = window as {
  readonly Capacitor?: { readonly isNativePlatform?: () => boolean };
};

async function configure(): Promise<ApplicationConfig> {
  if (Capacitor?.isNativePlatform?.() !== true) {
    return appConfig;
  }

  const { installedAppConfig } = await import('./app/native/installed-app');
  return installedAppConfig();
}

feelTouches({ vibrate: true });

configure()
  .then((config) => bootstrapApplication(App, config))
  .catch((error: unknown) => {
    console.error(error);
  });
