import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Icon, MapCanvas, MapPin } from 'shared';
import { problemText } from '../order/order-api';
import { Explorer } from './explorer';
import { frameAround, Framing } from './map-framing';
import { StoreApi, Wanted } from './store-api';
import { listStore, openFirst } from './store-status';
import { StoreRow } from './store-row';
import { FoundStore, StorePin } from './store.types';
import { Zone } from './zone';

/** Las que se ven al abrir el mapa: las primeras de la lista. */
const FIRST_SEEN = 3;

/** Lo bastante cerca para leer las calles de la tienda. */
const STORE_ZOOM = 14;

/** Se espera a que las tarjetas se queden quietas. */
const SETTLE_MS = 120;

/** Las tiendas en un mapa de pantalla completa. El pin y su tarjeta van juntos: mover una mueve al otro. */
@Component({
  selector: 'app-store-map',
  imports: [Icon, MapCanvas, StoreRow],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './store-map.css',
  template: `
    <al-map
      label="Mapa de las tiendas"
      [center]="framing().center"
      [zoom]="framing().zoom"
      [pins]="pins()"
      [you]="here()"
      (moved)="zoom = $event.zoom"
      (picked)="pick($event)"
    />
    <div class="head">
      <button type="button" class="button" (click)="closed.emit()">
        <al-icon name="list" [size]="24" /> Ver lista
      </button>
      @if (problem(); as text) {
        <p role="alert">{{ text }}</p>
      } @else if (found()?.length === 0) {
        <p role="status">Nadie por aquí tiene eso</p>
      }
    </div>
    <ul #strip (scroll)="onScroll()">
      @for (listed of cards(); track listed.store.slug) {
        <li [attr.data-slug]="listed.store.slug" [class.chosen]="listed.store.slug === chosen()">
          <app-store-row [listed]="listed" />
        </li>
      }
    </ul>
  `,
})
export class StoreMap {
  /** La hora: de ella depende cuál está abierta. */
  readonly time = input.required<number>();
  readonly closed = output();

  private readonly explorer = inject(Explorer);
  private readonly api = inject(StoreApi);
  private readonly injector = inject(Injector);
  private readonly strip = viewChild.required<ElementRef<HTMLElement>>('strip');
  protected readonly here = computed(() => this.explorer.zone()?.here ?? null);
  protected readonly found = signal<readonly StorePin[] | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly chosen = signal<string | null>(null);

  /** Las que se tocaron en el mapa y no venían en la lista. */
  private readonly extra = signal<readonly FoundStore[]>([]);
  protected readonly cards = computed(() => {
    const listed = this.explorer.found()?.stores ?? [];
    const known = new Set(listed.map(({ store }) => store.slug));
    return openFirst(
      [...listed, ...this.extra().filter(({ store }) => !known.has(store.slug))].map((store) =>
        listStore(store, this.here(), this.time()),
      ),
    );
  });
  protected readonly pins = computed<readonly MapPin[]>(() =>
    (this.found() ?? []).map(({ slug, latitude, longitude, attending }) => ({
      id: slug,
      latitude,
      longitude,
      quiet: !attending,
      chosen: slug === this.chosen(),
    })),
  );
  protected readonly framing = signal<Framing>(this.start());
  protected zoom = this.framing().zoom;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private turn = 0;

  constructor() {
    effect(() => {
      const zone = this.explorer.zone();
      const wanted = { text: this.explorer.text().trim(), craving: this.explorer.craving() };
      this.time(); // Cada minuto pudo abrir o cerrar alguna.
      if (zone !== null) {
        void untracked(() => this.load(zone, wanted));
      }
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.settle);
    });
  }

  /** Abre con la persona en medio y las primeras tiendas de la lista a la vista. */
  private start(): Framing {
    const here = this.here();
    if (here === null) {
      throw new Error('Falta saber dónde buscar.');
    }

    return frameAround(
      here,
      (this.explorer.found()?.stores ?? []).slice(0, FIRST_SEEN).map(({ store }) => store),
    );
  }

  protected async pick(slug: string): Promise<void> {
    if (!this.cards().some(({ store }) => store.slug === slug)) {
      try {
        const page = await this.api.page(slug);
        if (page === null) {
          return;
        }

        this.extra.update((extra) => [...extra, { store: page.store, matches: [] }]);
      } catch (error) {
        this.problem.set(problemText(error));
        return;
      }
    }

    this.chosen.set(slug);
    // La tarjeta pudo agregarse apenas.
    afterNextRender(
      () => {
        this.cardOf(slug)?.scrollIntoView({ block: 'nearest', inline: 'center' });
      },
      { injector: this.injector },
    );
  }

  /** En celular van de lado: la que queda en medio es la elegida. En computadora son una lista y no cambia nada. */
  protected onScroll(): void {
    clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      const strip = this.strip().nativeElement;
      if (strip.scrollWidth <= strip.clientWidth) {
        return;
      }

      const middle = strip.scrollLeft + strip.clientWidth / 2;
      const nearest = [...strip.children]
        .map((card) => card as HTMLElement)
        .sort((one, other) => fromMiddle(one, middle) - fromMiddle(other, middle))
        .at(0)?.dataset['slug'];
      if (nearest !== undefined && nearest !== this.chosen()) {
        this.show(nearest);
      }
    }, SETTLE_MS);
  }

  private show(slug: string): void {
    this.chosen.set(slug);
    const store = this.cards().find((listed) => listed.store.slug === slug)?.store;
    if (store !== undefined) {
      this.framing.set({ center: store, zoom: Math.max(this.zoom, STORE_ZOOM) });
    }
  }

  private cardOf(slug: string): Element | undefined {
    return [...this.strip().nativeElement.children].find(
      (card) => (card as HTMLElement).dataset['slug'] === slug,
    );
  }

  private async load(zone: Zone, wanted: Wanted): Promise<void> {
    const turn = ++this.turn;
    try {
      const found = await this.api.findPins(zone, wanted);
      if (turn === this.turn) {
        this.found.set(found);
        this.problem.set(null);
      }
    } catch (error) {
      if (turn === this.turn) {
        this.problem.set(problemText(error));
      }
    }
  }
}

const fromMiddle = (card: HTMLElement, middle: number): number =>
  Math.abs(card.offsetLeft + card.offsetWidth / 2 - middle);
