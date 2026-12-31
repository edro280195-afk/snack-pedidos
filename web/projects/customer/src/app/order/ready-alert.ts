import { inject, Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Note, orderNumber, playMelody } from 'shared';
import { PageOrder, Store } from './order-page.types';

const MELODY: readonly Note[] = [
  { pitch: 659, at: 0, length: 0.2 },
  { pitch: 880, at: 0.18, length: 0.2 },
  { pitch: 1319, at: 0.36, length: 0.45 },
  { pitch: 880, at: 0.9, length: 0.2 },
  { pitch: 1319, at: 1.08, length: 0.6 },
];
const LOUDNESS = 0.7;

/** Que se note que ya está listo aunque la página esté en otra pestaña: suena, vibra y cambia el título. */
@Injectable()
export class ReadyAlert {
  private readonly title = inject(Title);
  private context: AudioContext | null = null;

  /**
   * El navegador no deja sonar nada antes del primer toque.
   * @returns Función para soltar el audio al salir.
   */
  prepare(): () => void {
    const wake = (): void => {
      if (typeof AudioContext === 'undefined') {
        return;
      }

      this.context ??= new AudioContext();
      if (this.context.state !== 'running') {
        void this.context.resume();
      }
    };
    document.addEventListener('click', wake);
    return () => {
      document.removeEventListener('click', wake);
      void this.context?.close();
      this.context = null;
    };
  }

  ring(): void {
    if (this.context?.state === 'running') {
      playMelody(this.context, MELODY, LOUDNESS);
    }

    if ('vibrate' in navigator) {
      navigator.vibrate([200, 100, 200, 100, 400]);
    }
  }

  /** Antes de que lo acepten todavía no hay número que enseñar. */
  nameTab(order: PageOrder | null, store: Store): void {
    if (order === null) {
      this.title.setTitle(`Tu pedido · ${store.name}`);
      return;
    }

    const number = orderNumber(order);
    this.title.setTitle(
      order.status === 'ready' ? `¡Listo! Pedido ${number}` : `Pedido ${number} · ${store.name}`,
    );
  }
}
