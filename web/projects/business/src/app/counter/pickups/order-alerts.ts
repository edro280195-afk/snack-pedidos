import { Signal, WritableSignal } from '@angular/core';

/**
 * Lo que solo puede hacer la app instalada en una tableta: avisar de un pedido de la app con la pantalla apagada, en otra
 * aplicación o cerrada. En un navegador no existe.
 */
export abstract class OrderAlerts {
  /** Si la app no se está viendo, suena la tableta. */
  abstract readonly on: Signal<boolean>;

  /** La tienda recibe pedidos por la app y Android no deja avisar: alguien tiene que permitirlo. */
  abstract readonly blocked: Signal<boolean>;

  /** El pedido que tocaron en el aviso. */
  abstract readonly opened: WritableSignal<string | null>;

  /** La app ya enseña lo que espera respuesta y suena ella: que la tableta se calle. */
  abstract hush(): void;

  /** Lo pregunta Android, o abre sus ajustes si ya habían dicho que no. */
  abstract allow(): Promise<void>;
}
