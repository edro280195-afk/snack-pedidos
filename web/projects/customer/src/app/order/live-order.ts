import { inject, Injectable } from '@angular/core';
import { OrderApi, OrderLink } from './order-api';

const WAITS_MS = [0, 2_000, 5_000, 10_000, 30_000];

export interface OrderChange {
  readonly reload: boolean;
  /** Solo se movió la fila. */
  readonly ahead: number | null;
}

export interface LiveListener {
  readonly changed: (change: OrderChange) => void;
  /** Mientras no esté conectado, la página consulta por su cuenta. */
  readonly connected: (connected: boolean) => void;
}

/** El aviso en vivo de un pedido. Su código se baja después de mostrar la página, para que abra rápido. */
@Injectable({ providedIn: 'root' })
export class LiveOrder {
  private readonly api = inject(OrderApi);

  /** @returns Función para desconectarse. */
  connect(link: OrderLink, listener: LiveListener): () => void {
    let wanted = true;
    let stop = (): void => undefined;
    void this.open(link, listener, () => wanted).then(
      (close) => {
        stop = close;
        if (!wanted) {
          close();
        }
      },
      () => undefined,
    );
    return () => {
      wanted = false;
      stop();
    };
  }

  private async open(
    link: OrderLink,
    listener: LiveListener,
    isWanted: () => boolean,
  ): Promise<() => void> {
    const { HubConnectionBuilder, LogLevel } = await import('@microsoft/signalr');
    const connection = new HubConnectionBuilder()
      .withUrl(this.api.hubUrl(link), { withCredentials: false })
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
          WAITS_MS[Math.min(previousRetryCount, WAITS_MS.length - 1)],
      })
      .configureLogging(LogLevel.None)
      .build();
    connection.on('orderChanged', listener.changed);
    connection.onreconnecting(() => {
      listener.connected(false);
    });
    connection.onclose(() => {
      listener.connected(false);
    });
    connection.onreconnected(() => {
      listener.connected(true);
    });

    // Si no logra conectarse no insiste: la página ya consulta sola cada 15 segundos.
    if (isWanted()) {
      connection.start().then(
        () => {
          listener.connected(true);
        },
        () => undefined,
      );
    }

    return () => void connection.stop();
  }
}
