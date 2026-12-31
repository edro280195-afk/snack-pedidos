import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Note, Pickup } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { Speaker } from '../../ui/speaker';
import { timeLeft, waitingPickups } from './pickups';

/** Tres notas que suben y regresan: no se confunde con los sonidos de Cocina. */
const RING: readonly Note[] = [
  { pitch: 784, at: 0, length: 0.16 },
  { pitch: 1047, at: 0.16, length: 0.16 },
  { pitch: 1319, at: 0.32, length: 0.16 },
  { pitch: 1047, at: 0.48, length: 0.4 },
];
const LOUDNESS = 0.62;

/** Mientras nadie conteste, vuelve a sonar. */
const RING_AGAIN_MS = 20_000;

/**
 * Lo que se ordenó desde la app y espera respuesta. Hay uno solo para todo el equipo: suena igual en Mostrador, en
 * Administrar o con la tableta en reposo, y al pasar de una pantalla a otra no vuelve a empezar.
 */
@Injectable({ providedIn: 'root' })
export class PickupDesk {
  private readonly shop = inject(ShopStore);
  private readonly speaker = inject(Speaker);
  private readonly now = signal(Date.parse(this.shop.now()));
  private readonly all = computed(() => this.shop.state()?.pickups ?? []);

  readonly waiting = computed(() => waitingPickups(this.all(), this.now()));

  /** El que está abierto en pantalla para contestarlo. */
  readonly shown = signal<Pickup | null>(null);

  private readonly ids = computed(() =>
    this.waiting()
      .map((pickup) => pickup.id)
      .join(),
  );

  constructor() {
    inject(DestroyRef).onDestroy(this.speaker.prepare());

    // El reloj solo corre mientras hay algo que contestar.
    const counts = computed(() => this.all().length > 0);
    effect((onCleanup) => {
      if (!counts()) {
        return;
      }

      const update = (): void => {
        this.now.set(Date.parse(this.shop.now()));
      };
      update();
      const timer = setInterval(update, 1_000);
      onCleanup(() => {
        clearInterval(timer);
      });
    });

    let heard = new Set<string>();
    effect((onCleanup) => {
      if (this.ids() === '') {
        // Al cambiar de pantalla un navegador vuelve a cargar: mientras, no se olvida lo que ya sonó.
        heard = untracked(this.shop.state) === null ? heard : new Set();
        return;
      }

      const ids = untracked(this.waiting).map((pickup) => pickup.id);
      if (ids.some((id) => !heard.has(id))) {
        this.ring();
      }

      heard = new Set(ids);
      const timer = setInterval(() => {
        this.ring();
      }, RING_AGAIN_MS);
      onCleanup(() => {
        clearInterval(timer);
      });
    });
  }

  isWaiting(pickup: Pickup): boolean {
    return this.waiting().some((one) => one.id === pickup.id);
  }

  left(pickup: Pickup): string {
    return timeLeft(pickup, this.now());
  }

  /** Con el pedido ya abierto en pantalla no hace falta insistir. */
  private ring(): void {
    if (untracked(this.shown) === null) {
      this.speaker.play(RING, LOUDNESS);
    }
  }
}
