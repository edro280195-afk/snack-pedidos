import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** Los más recientes que se guardan mientras no se pueden mandar. */
const MAX_GAPS = 100;

interface Gap {
  readonly id: string;
  readonly wentOfflineAt: string;
  readonly cameBackAt: string;
  readonly pendingCommands: number;
}

interface Log {
  readonly offlineSince: string | null;
  readonly gaps: readonly Gap[];
}

const EMPTY: Log = { offlineSince: null, gaps: [] };

/** Cuánto tiempo se queda sin internet cada pantalla. Se anota aquí y se reporta al volver. */
@Injectable({ providedIn: 'root' })
export class ConnectionLog {
  private readonly http = inject(HttpClient);
  private key = '';
  private log = EMPTY;
  private reporting = false;

  open(deviceId: string): void {
    this.key = `antojo:cortes-de-internet:${deviceId}`;
    const text = localStorage.getItem(this.key);
    this.log = text === null ? EMPTY : (JSON.parse(text) as Log);
  }

  noteLost(at: string): void {
    if (this.log.offlineSince === null) {
      this.write({ ...this.log, offlineSince: at });
    }
  }

  /** Se llama cada vez que la API contesta. Si no había corte ni nada por reportar, no hace nada. */
  async noteBack(at: string, pendingCommands: number): Promise<void> {
    const { offlineSince, gaps } = this.log;
    if (offlineSince !== null) {
      const gap = {
        id: crypto.randomUUID(),
        wentOfflineAt: offlineSince,
        // Si alguien corrigió el reloj a la mitad, no puede volver antes de irse.
        cameBackAt: at < offlineSince ? offlineSince : at,
        pendingCommands,
      };
      this.write({ offlineSince: null, gaps: [...gaps, gap].slice(-MAX_GAPS) });
    }

    await this.report();
  }

  private async report(): Promise<void> {
    const events = this.log.gaps;
    if (events.length === 0 || this.reporting) {
      return;
    }

    this.reporting = true;
    const key = this.key;
    try {
      await firstValueFrom(this.http.post('/api/device/connectivity', { events }));
      if (key === this.key) {
        this.write({ ...this.log, gaps: this.log.gaps.filter((gap) => !events.includes(gap)) });
      }
    } catch {
      // Se vuelve a intentar con la siguiente señal. Repetirlo no lo registra dos veces.
    } finally {
      this.reporting = false;
    }
  }

  private write(log: Log): void {
    this.log = log;
    if (log.offlineSince === null && log.gaps.length === 0) {
      localStorage.removeItem(this.key);
    } else {
      localStorage.setItem(this.key, JSON.stringify(log));
    }
  }
}
