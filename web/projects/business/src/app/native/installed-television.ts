import { App } from '@capacitor/app';
import { registerPlugin } from '@capacitor/core';
import { signal } from '@angular/core';
import { Television } from '../tv/television';

interface TelevisionPlugin {
  describe(): Promise<{ readonly isTelevision: boolean; readonly opensAlone: boolean }>;
  askToOpenAlone(): Promise<void>;
}

const plugin = registerPlugin<TelevisionPlugin>('Television');

export class InstalledTelevision extends Television {
  private readonly allowed = signal(false);
  readonly opensAlone = this.allowed.asReadonly();

  private constructor(opensAlone: boolean) {
    super();
    this.allowed.set(opensAlone);
  }

  /** @returns Nulo si es una tableta. */
  static async find(): Promise<InstalledTelevision | null> {
    const { isTelevision, opensAlone } = await plugin.describe();
    if (!isTelevision) {
      return null;
    }

    const television = new InstalledTelevision(opensAlone);
    // El permiso se da en los ajustes de la tele: al regresar puede haber cambiado.
    await App.addListener('resume', () => void television.review());
    return television;
  }

  askToOpenAlone(): Promise<void> {
    return plugin.askToOpenAlone();
  }

  private async review(): Promise<void> {
    this.allowed.set((await plugin.describe()).opensAlone);
  }
}
