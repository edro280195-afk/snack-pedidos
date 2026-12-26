import { inject, Injectable, signal } from '@angular/core';
import { Station } from './station';
import { KitchenSound } from './tickets';

interface Note {
  readonly pitch: number;
  /** Segundos desde que empieza el sonido. */
  readonly at: number;
  readonly length: number;
}

/** Se distinguen sin ver la pantalla: el pedido sube, el cambio repite y la solicitud pregunta. */
const MELODIES: Readonly<Record<KitchenSound, readonly Note[]>> = {
  order: [
    { pitch: 659, at: 0, length: 0.22 },
    { pitch: 880, at: 0.18, length: 0.22 },
    { pitch: 1319, at: 0.36, length: 0.5 },
  ],
  change: [
    { pitch: 784, at: 0, length: 0.14 },
    { pitch: 784, at: 0.2, length: 0.14 },
    { pitch: 784, at: 0.4, length: 0.3 },
  ],
  request: [
    { pitch: 988, at: 0, length: 0.2 },
    { pitch: 740, at: 0.2, length: 0.2 },
    { pitch: 1175, at: 0.44, length: 0.55 },
  ],
};

/** De nada a todo lo que da la tableta. El oído nota saltos parejos si crecen así. */
const LOUDNESS = [0, 0.08, 0.18, 0.36, 0.62, 1];

/** Los avisos de cocina. Se generan en la tableta: no hay archivos que descargar. */
@Injectable({ providedIn: 'root' })
export class Sounds {
  private readonly station = inject(Station);
  private readonly silenced = signal(false);
  private context: AudioContext | null = null;

  /** El navegador no deja sonar nada hasta que alguien toca la pantalla. */
  readonly blocked = this.silenced.asReadonly();

  /** @returns Función para soltar el audio al salir de la pantalla. */
  prepare(): () => void {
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
    // En pantallas táctiles el permiso llega al soltar el dedo, no al ponerlo.
    document.addEventListener('click', wake);
    this.context = context;
    update();
    return () => {
      context.removeEventListener('statechange', update);
      document.removeEventListener('click', wake);
      this.context = null;
      void context.close();
    };
  }

  play(sound: KitchenSound): void {
    const context = this.context;
    const loudness = LOUDNESS[this.station.settings().volume];
    if (context?.state !== 'running' || loudness === 0) {
      return;
    }

    for (const note of MELODIES[sound]) {
      const start = context.currentTime + note.at;
      const end = start + note.length;
      const tone = context.createOscillator();
      tone.type = 'triangle';
      tone.frequency.value = note.pitch;

      // Entra y sale suave: cortado de golpe truena la bocina.
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(loudness, start + 0.015);
      envelope.gain.exponentialRampToValueAtTime(0.0001, end);
      tone.connect(envelope).connect(context.destination);
      tone.start(start);
      tone.stop(end);
    }
  }
}
