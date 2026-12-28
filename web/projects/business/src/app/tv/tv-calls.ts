import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Note } from 'shared';
import { TvOrder, TvState } from '../api/types';
import { Speaker } from '../ui/speaker';
import { isReady, justReady } from './tv-rules';

const CALL_MS = 6_000;

/** Los que se juntan mientras se anuncia otro salen en la misma pantalla. Uno por uno taparían la lista mucho rato. */
const MAX_TOGETHER = 3;

/** Campana de dos golpes que sube: se oye entre la plática sin parecer alarma. */
const CHIME: readonly Note[] = [
  { pitch: 784, at: 0, length: 0.5 },
  { pitch: 1047, at: 0.22, length: 0.5 },
  { pitch: 1568, at: 0.44, length: 1.1 },
];

/** Al máximo. Qué tan fuerte suena lo decide el volumen de la tele. */
const LOUDNESS = 1;

/** Los pedidos que acaban de quedar listos ocupan toda la pantalla unos segundos, con sonido. */
@Injectable()
export class TvCalls {
  private readonly speaker = inject(Speaker);
  private readonly onScreen = signal<readonly TvOrder[]>([]);
  private waiting: readonly TvOrder[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  readonly showing = this.onScreen.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
    });
  }

  review(before: TvState | null, now: TvState): void {
    const ready = new Set(now.orders.filter(isReady).map(({ id }) => id));
    const news = justReady(before, now);
    const isNews = new Set(news.map(({ id }) => id));
    // Si alguien deshizo el "listo" o ya lo entregaron, no hay a quién llamar.
    this.waiting = [...this.waiting.filter(({ id }) => ready.has(id) && !isNews.has(id)), ...news];
    const still = this.onScreen().filter(({ id }) => ready.has(id));
    if (still.length < this.onScreen().length) {
      this.onScreen.set(still);
    }

    if (still.length === 0) {
      this.next();
    }
  }

  private next(): void {
    clearTimeout(this.timer);
    const orders = this.waiting.slice(0, MAX_TOGETHER);
    this.waiting = this.waiting.slice(MAX_TOGETHER);
    this.onScreen.set(orders);
    if (orders.length > 0) {
      this.speaker.play(CHIME, LOUDNESS);
      this.timer = setTimeout(() => {
        this.next();
      }, CALL_MS);
    }
  }
}
