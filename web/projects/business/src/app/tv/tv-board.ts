import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { Icon, openingText, OrderNumberPipe } from 'shared';
import { TvState } from '../api/types';
import { Speaker } from '../ui/speaker';
import { TvCalls } from './tv-calls';
import { TvFeed } from './tv-feed';
import { openOrders, pageAt, readyOrders } from './tv-rules';
import { TvZone } from './tv-zone';

const PAGE_MS = 8_000;

interface Shape {
  readonly rows: number;
  readonly columns: number;
}

/** Cuántos caben sin que deje de leerse desde lejos. Sin nombres, los números se acomodan en columnas. */
const PREPARING = { named: { rows: 6, columns: 1 }, bare: { rows: 5, columns: 3 } } as const;
const READY = { named: { rows: 4, columns: 1 }, bare: { rows: 3, columns: 2 } } as const;
const MANY_READY = { named: { rows: 6, columns: 1 }, bare: { rows: 4, columns: 3 } } as const;

const sizeOf = ({ rows, columns }: Shape): number => rows * columns;

/** Lo que ven los clientes: qué se está preparando y qué ya pueden recoger. */
@Component({
  selector: 'app-tv-board',
  imports: [Icon, OrderNumberPipe, TvZone],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [TvCalls, TvFeed],
  // La flecha estorba en una computadora conectada a la tele, salvo cuando falta dar un clic.
  host: { '[style.cursor]': "speaker.blocked() ? null : 'none'" },
  styleUrl: './tv-board.css',
  templateUrl: './tv-board.html',
})
export class TvBoard {
  protected readonly feed = inject(TvFeed);
  protected readonly calls = inject(TvCalls);
  protected readonly speaker = inject(Speaker);

  /** Cuántas páginas han pasado. Las dos mitades cambian a la vez. */
  private readonly turn = signal(0);

  protected readonly view = computed(() => {
    const state = this.feed.state();
    if (state === null) {
      return null;
    }

    const kind = state.orders.some(({ customerName }) => customerName !== null) ? 'named' : 'bare';
    const ready = readyOrders(state);
    const few = READY[kind];
    const readyShape = ready.length <= sizeOf(few) ? few : MANY_READY[kind];
    const preparingShape = PREPARING[kind];
    return {
      name: state.business.name,
      hours: openUntil(state),
      preparing: {
        shape: preparingShape,
        page: pageAt(openOrders(state), sizeOf(preparingShape), this.turn()),
      },
      ready: {
        shape: readyShape,
        isRoomy: readyShape === few,
        page: pageAt(ready, sizeOf(readyShape), this.turn()),
      },
    };
  });

  protected readonly drawings = ['tostitos', 'elote-en-vaso', 'chamoyada'];

  /** Si no se pudo bajar, el nombre basta. */
  protected readonly logo = linkedSignal(() => this.feed.state()?.business.logoUrl ?? null);

  constructor() {
    const pages = setInterval(() => {
      // Después de un anuncio se empieza por la primera página: ahí está el que se acaba de anunciar.
      this.turn.update((turn) => (this.calls.showing().length > 0 ? 0 : turn + 1));
    }, PAGE_MS);
    const release = this.speaker.prepare();
    inject(DestroyRef).onDestroy(() => {
      clearInterval(pages);
      release();
    });
  }
}

/** Solo mientras está abierto: "Abre a las 5" con gente formada confunde. */
function openUntil({ business: { opening, timezone }, serverTime }: TvState): string | null {
  const now = Date.parse(serverTime);
  return opening === null || Date.parse(opening.opensAt) > now
    ? null
    : openingText([opening], timezone, now);
}
