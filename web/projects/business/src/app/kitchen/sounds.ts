import { inject, Injectable } from '@angular/core';
import { Note } from 'shared';
import { Speaker } from '../ui/speaker';
import { Station } from './station';
import { KitchenSound } from './tickets';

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

/** Los avisos de cocina, tan fuerte como los pidió quien usa esa tableta. */
@Injectable({ providedIn: 'root' })
export class Sounds {
  private readonly station = inject(Station);
  private readonly speaker = inject(Speaker);

  readonly blocked = this.speaker.blocked;

  /** @returns Función para soltar el audio al salir de la pantalla. */
  prepare(): () => void {
    return this.speaker.prepare();
  }

  play(sound: KitchenSound): void {
    this.speaker.play(MELODIES[sound], LOUDNESS[this.station.settings().volume]);
  }
}
