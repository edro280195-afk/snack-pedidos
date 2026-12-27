import { ApplicationConfig, mergeApplicationConfig, provideAppInitializer } from '@angular/core';
import { appConfig } from '../app.config';
import { SafeStore } from '../session/safe-store';
import { PhotoShelf } from '../shop/photo-shelf';
import { ShopVault } from '../shop/shop-vault';
import { listenBackButton } from './back-button';
import { openCapacitorDatabase } from './capacitor-database';
import { capacitorFiles } from './capacitor-files';
import { KeystoreSafe } from './keystore-safe';
import { runTablet } from './tablet';
import { TabletPhotos } from './tablet-photos';
import { TabletVault } from './tablet-vault';

/** La misma app, con lo que solo puede hacer instalada en una tableta. */
export async function installedAppConfig(): Promise<ApplicationConfig> {
  const safe = await KeystoreSafe.open();
  const photos = new TabletPhotos(capacitorFiles);
  await listenBackButton();
  return mergeApplicationConfig(appConfig, {
    providers: [
      { provide: SafeStore, useValue: safe },
      { provide: ShopVault, useValue: new TabletVault(openCapacitorDatabase) },
      { provide: PhotoShelf, useValue: photos },
      provideAppInitializer(() => {
        runTablet(photos);
      }),
    ],
  });
}
