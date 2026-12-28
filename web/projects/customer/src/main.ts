import { bootstrapApplication } from '@angular/platform-browser';
import { feelTouches } from 'shared';
import { appConfig } from './app/app.config';
import { App } from './app/app';

feelTouches({ vibrate: false });

bootstrapApplication(App, appConfig).catch((error: unknown) => {
  console.error(error);
});
