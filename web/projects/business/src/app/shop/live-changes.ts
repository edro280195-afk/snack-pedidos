import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { HubConnectionBuilder, IHttpConnectionOptions, LogLevel } from '@microsoft/signalr';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api-base-url';
import { SafeStore } from '../session/safe-store';

const WAITS_MS = [0, 1_000, 2_000, 5_000, 10_000];
const FIRST_TRY_WAIT_MS = 5_000;

/**
 * Aviso en vivo de que algo cambió en el negocio. Solo trae la revisión: el contenido se pide aparte. Si no logra
 * conectarse no pasa nada grave, porque la señal de cada 10 segundos también la trae.
 */
@Injectable({ providedIn: 'root' })
export class LiveChanges {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_URL)}/hubs/device`;

  /**
   * El navegador se identifica con su cookie. La app instalada no puede mandar encabezados aquí: pide un pase que dura
   * un minuto y solo sirve para abrir esta conexión.
   */
  private readonly options: IHttpConnectionOptions =
    inject(SafeStore, { optional: true }) === null
      ? {}
      : { withCredentials: false, accessTokenFactory: () => this.askForPass() };

  /**
   * @param onChange Recibe la revisión nueva, o nulo si se reconectó y pudo perderse alguna.
   * @returns Función para desconectarse.
   */
  connect(onChange: (revision: number | null) => void): () => void {
    const connection = new HubConnectionBuilder()
      .withUrl(this.url, this.options)
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
          WAITS_MS[Math.min(previousRetryCount, WAITS_MS.length - 1)],
      })
      .configureLogging(LogLevel.None)
      .build();
    connection.on('changed', (message: { readonly revision: number }) => {
      onChange(message.revision);
    });
    connection.onreconnected(() => {
      onChange(null);
    });

    let wanted = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = async (): Promise<void> => {
      try {
        await connection.start();
        if (!wanted) {
          await connection.stop();
        }
      } catch {
        // La reconexión automática solo cubre a quien ya se había conectado una vez.
        if (wanted) {
          timer = setTimeout(() => void open(), FIRST_TRY_WAIT_MS);
        }
      }
    };
    void open();

    return () => {
      wanted = false;
      clearTimeout(timer);
      void connection.stop();
    };
  }

  private async askForPass(): Promise<string> {
    const { token } = await firstValueFrom(
      this.http.post<{ readonly token: string }>('/api/device/live-pass', null),
    );
    return token;
  }
}
