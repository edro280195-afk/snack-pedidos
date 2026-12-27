import { Injectable } from '@angular/core';
import { Command, ShopState } from 'shared';

/** Un cambio ya aplicado en pantalla. Se suelta cuando lo que manda la API ya lo incluye. */
export interface Pending {
  readonly command: Command;
  /** Vacía mientras la API no contesta. */
  readonly revision: number | null;
}

/** Un cambio hecho sin internet que la API ya no aceptó. Alguien decide qué hacer con él. */
export interface Refused {
  readonly command: Command;
  readonly code: string;
  readonly reason: string;
}

export interface OtherCounter {
  readonly id: string;
  readonly name: string;
  readonly seenAt: string;
}

/** Lo último que se supo por la API, para saberlo también después de reiniciar sin internet. */
export interface Signals {
  readonly kitchenSeenAt: string | null;
  readonly otherCounters: readonly OtherCounter[];
  /** Cuánto va adelantado o atrasado el reloj de este equipo, en milisegundos. */
  readonly clockOffset: number;
}

export interface SavedShop {
  readonly state: ShopState | null;
  readonly pending: readonly Pending[];
  readonly refused: readonly Refused[];
  readonly signals: Signals | null;
}

/** Lo que cambia de una sola vez: o se guarda todo o no se guarda nada. */
export interface VaultChange {
  readonly state?: ShopState;
  /** Nuevos, o que ya tienen respuesta. */
  readonly pending?: readonly Pending[];
  /** Identificadores de los que ya no esperan nada. */
  readonly settled?: readonly string[];
  readonly refused?: readonly Refused[];
  /** Identificadores de los rechazados que alguien ya atendió. */
  readonly reviewed?: readonly string[];
  readonly signals?: Signals;
}

export interface VaultOwner {
  readonly deviceId: string;
  readonly slug: string;
}

/** Dónde guarda este equipo lo de la tienda, por si se apaga o se recarga. */
@Injectable({ providedIn: 'root', useFactory: () => new BrowserVault() })
export abstract class ShopVault {
  /** Si lo guardado sobrevive a un reinicio. Solo entonces se vende sin internet. */
  abstract readonly worksOffline: boolean;

  /** Lo que había guardado. De aquí en adelante, todo lo que se guarde es de esa tienda. */
  abstract open(owner: VaultOwner): Promise<SavedShop>;

  /** Termina cuando ya está en disco. */
  abstract save(change: VaultChange): Promise<void>;
}

/**
 * En el navegador solo se guarda lo que se mandó y todavía no tiene respuesta, por si se recarga la página a la mitad:
 * al volver se manda otra vez con el mismo commandId, así que nunca se cobra ni se registra dos veces.
 */
export class BrowserVault extends ShopVault {
  readonly worksOffline = false;

  /** Va por equipo vinculado: lo de una tienda nunca se manda a otra. */
  private key = '';
  private commands = new Map<string, Command>();

  open({ deviceId }: VaultOwner): Promise<SavedShop> {
    this.key = `antojo:sin-enviar:${deviceId}`;
    const text = localStorage.getItem(this.key);
    const commands = text === null ? [] : (JSON.parse(text) as readonly Command[]);
    this.commands = new Map(commands.map((command) => [command.commandId, command]));
    return Promise.resolve({
      state: null,
      pending: commands.map((command) => ({ command, revision: null })),
      refused: [],
      signals: null,
    });
  }

  save({ pending = [], settled = [] }: VaultChange): Promise<void> {
    for (const { command, revision } of pending) {
      if (revision === null) {
        this.commands.set(command.commandId, command);
      } else {
        this.commands.delete(command.commandId);
      }
    }

    settled.forEach((id) => this.commands.delete(id));
    if (this.commands.size === 0) {
      localStorage.removeItem(this.key);
    } else {
      localStorage.setItem(this.key, JSON.stringify(Array.from(this.commands.values())));
    }

    return Promise.resolve();
  }
}
