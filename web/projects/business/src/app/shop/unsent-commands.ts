import { inject, Injectable } from '@angular/core';
import { Command } from 'shared';
import { Session } from '../session/session';

/**
 * Lo que se mandó y todavía no tiene respuesta. Se guarda en el equipo por si se recarga la página a la mitad: al
 * volver se manda otra vez con el mismo commandId, así que nunca se cobra ni se registra dos veces.
 */
@Injectable({ providedIn: 'root' })
export class UnsentCommands {
  private readonly session = inject(Session);

  /** Va por equipo vinculado: lo de una tienda nunca se manda a otra. */
  private get key(): string {
    return `antojo:sin-enviar:${this.session.device()?.id ?? ''}`;
  }

  read(): readonly Command[] {
    const text = localStorage.getItem(this.key);
    return text === null ? [] : (JSON.parse(text) as readonly Command[]);
  }

  write(commands: readonly Command[]): void {
    if (commands.length === 0) {
      localStorage.removeItem(this.key);
    } else {
      localStorage.setItem(this.key, JSON.stringify(commands));
    }
  }
}
