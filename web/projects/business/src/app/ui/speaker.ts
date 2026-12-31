import { Injectable, signal } from '@angular/core';
import { Note, playMelody } from 'shared';

/** La bocina del equipo. Los sonidos se generan ahí mismo: no hay archivos que descargar. */
@Injectable({ providedIn: 'root' })
export class Speaker {
  private readonly silenced = signal(false);
  private context: AudioContext | null = null;
  private users = 0;
  private close: (() => void) | null = null;

  /** El navegador no deja sonar nada hasta que alguien toca la pantalla. */
  readonly blocked = this.silenced.asReadonly();

  /**
   * Varias partes de la app la usan a la vez, y es una sola: se apaga cuando la suelta la última.
   *
   * @returns Función para soltar el audio al salir de la pantalla.
   */
  prepare(): () => void {
    this.close ??= this.open();
    this.users++;
    let isHeld = true;
    return () => {
      this.users -= isHeld ? 1 : 0;
      isHeld = false;
      if (this.users === 0) {
        this.close?.();
        this.close = null;
      }
    };
  }

  /** @param loudness De 0 a 1. */
  play(melody: readonly Note[], loudness: number): void {
    if (this.context?.state === 'running' && loudness > 0) {
      playMelody(this.context, melody, loudness);
    }
  }

  private open(): () => void {
    if (typeof AudioContext === 'undefined') {
      return () => undefined;
    }

    const context = new AudioContext();
    const update = (): void => {
      this.silenced.set(context.state !== 'running');
    };
    const wake = (): void => {
      if (context.state !== 'running') {
        void context.resume();
      }
    };
    context.addEventListener('statechange', update);
    // En pantallas táctiles el permiso llega al soltar el dedo, no al ponerlo. Una tele solo tiene botones.
    document.addEventListener('click', wake);
    document.addEventListener('keydown', wake);
    // Al salir del reposo el equipo pudo haber callado a la app.
    document.addEventListener('visibilitychange', wake);
    this.context = context;
    update();
    return () => {
      context.removeEventListener('statechange', update);
      document.removeEventListener('click', wake);
      document.removeEventListener('keydown', wake);
      document.removeEventListener('visibilitychange', wake);
      this.context = null;
      void context.close();
    };
  }
}
