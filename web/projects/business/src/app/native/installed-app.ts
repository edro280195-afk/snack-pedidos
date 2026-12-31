import { ApplicationConfig, mergeApplicationConfig, provideAppInitializer } from '@angular/core';
import { registerPlugin } from '@capacitor/core';
import { appConfig } from '../app.config';
import { OrderAlerts } from '../counter/pickups/order-alerts';
import { SafeStore } from '../session/safe-store';
import { PhotoShelf } from '../shop/photo-shelf';
import { ShopVault } from '../shop/shop-vault';
import { Television } from '../tv/television';
import { listenBackButton } from './back-button';
import { openCapacitorDatabase } from './capacitor-database';
import { capacitorFiles } from './capacitor-files';
import { ALERTS_PLUGIN, AlertsPlugin, InstalledAlerts } from './installed-alerts';
import { InstalledTelevision } from './installed-television';
import { KeystoreSafe } from './keystore-safe';
import { runTablet } from './tablet';
import { TabletPhotos } from './tablet-photos';
import { TabletVault } from './tablet-vault';

/** La misma app, con lo que solo puede hacer instalada en una tableta o en una tele. */
export async function installedAppConfig(): Promise<ApplicationConfig> {
  const safe = await KeystoreSafe.open();
  const photos = new TabletPhotos(capacitorFiles);
  const television = await InstalledTelevision.find();
  await listenBackButton();
  return mergeApplicationConfig(appConfig, {
    providers: [
      { provide: SafeStore, useValue: safe },
      { provide: ShopVault, useValue: new TabletVault(openCapacitorDatabase) },
      { provide: PhotoShelf, useValue: photos },
      ...(television === null
        ? [
            { provide: ALERTS_PLUGIN, useValue: registerPlugin<AlertsPlugin>('OrderAlerts') },
            { provide: OrderAlerts, useClass: InstalledAlerts },
          ]
        : [{ provide: Television, useValue: television }]),
      provideAppInitializer(() => {
        runTablet(photos);
      }),
    ],
  });
}
