import { Signal } from '@angular/core';

/** Lo que solo puede hacer la app instalada en una tele. En un navegador o en una tableta no existe. */
export abstract class Television {
  /** Al encender la tele, la app se abre sin que nadie toque el control. */
  abstract readonly opensAlone: Signal<boolean>;

  /** Abre los ajustes de la tele donde se le da ese permiso. */
  abstract askToOpenAlone(): Promise<void>;
}
