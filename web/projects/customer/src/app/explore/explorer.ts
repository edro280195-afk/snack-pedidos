import { computed, inject, Injectable, signal } from '@angular/core';
import { problemText } from '../order/order-api';
import { distanceKm } from './distance';
import { Place } from './place';
import { StoreApi, Wanted } from './store-api';
import { FoundPlace, FoundStore, StoreCard } from './store.types';
import { Zone } from './zone';

/** Las que manda la API en cada pedazo. */
const PAGE_SIZE = 20;

/** Menos que esto no cambia qué tienda queda más cerca. */
const MOVED_KM = 0.5;

/** Lo que se encontró y con qué se buscó. */
export interface Found extends Wanted {
  readonly stores: readonly FoundStore[];
  readonly total: number;
  readonly inZone: number;
}

/**
 * Lo que alguien está buscando. Vive más que la pantalla: al regresar de una tienda todo sigue como lo dejó, sin volver a
 * cargar.
 */
@Injectable({ providedIn: 'root' })
export class Explorer {
  private readonly api = inject(StoreApi);
  private readonly place = inject(Place);

  /** Nulo mientras no sepamos dónde buscar. */
  readonly zone = signal<Zone | null>(null);
  readonly locating = signal(false);

  /** Mientras se recupera lo que eligió la última vez. */
  readonly resuming = signal(true);
  readonly refused = signal(false);

  readonly text = signal('');
  readonly craving = signal<string | null>(null);
  readonly found = signal<Found | null>(null);
  readonly cravings = signal<readonly string[]>([]);
  readonly problem = signal<string | null>(null);
  readonly adding = signal(false);
  readonly hasMore = computed(() => {
    const found = this.found();
    return found !== null && this.pages() * PAGE_SIZE < found.total;
  });

  /** La de la tienda más cercana. Nulo si no hay ninguna. */
  private readonly city = signal<string | null>(null);

  /** Cerca de qué: la dirección que escribió o su ciudad. */
  readonly placeName = computed(() => this.zone()?.name ?? this.city());

  /** La tienda que se abrió al último: su foto crece hasta su página y al volver regresa a su lugar. */
  readonly opened = signal<string | null>(null);

  private readonly pages = signal(1);
  private started = false;

  /** Solo cuenta la respuesta de lo último que se buscó. */
  private turn = 0;

  /** Con la zona de la última vez, si la hay. */
  async start(): Promise<void> {
    if (this.started) {
      await this.refresh();
      return;
    }

    this.started = true;
    const zone = await this.place.resume();
    const chosen = this.zone() !== null; // No esperó y escribió su dirección.
    if (zone !== null && !chosen) {
      this.zone.set(zone);
    }

    this.resuming.set(false);
    if (zone !== null && !chosen) {
      await this.search();
    }
  }

  async locate(): Promise<void> {
    this.refused.set(false);
    this.locating.set(true);
    try {
      const zone = await this.place.locate();
      this.locating.set(false);
      await this.goTo(zone);
    } catch {
      this.refused.set(true);
    } finally {
      this.locating.set(false);
    }
  }

  async choose(place: FoundPlace): Promise<void> {
    this.refused.set(false);
    await this.goTo(this.place.choose(place));
  }

  private async goTo(zone: Zone): Promise<void> {
    this.zone.set(zone);
    this.text.set('');
    this.craving.set(null);
    this.found.set(null);
    this.cravings.set([]);
    this.city.set(null);
    await this.search();
  }

  async look(wanted: Partial<Wanted>): Promise<void> {
    this.text.set(wanted.text ?? this.text());
    this.craving.set(wanted.craving === undefined ? this.craving() : wanted.craving);
    await this.search();
  }

  async search(): Promise<void> {
    const turn = ++this.turn;
    this.pages.set(1);
    this.problem.set(null);
    try {
      const found = await this.read(1);
      if (turn === this.turn) {
        this.found.set(found);
      }
    } catch (error) {
      if (turn === this.turn) {
        this.found.set(null); // Lo que se veía era de otra búsqueda.
        this.problem.set(problemText(error));
      }
    }
  }

  async more(): Promise<void> {
    this.adding.set(true);
    const turn = ++this.turn;
    try {
      const found = await this.read(this.pages() + 1);
      if (turn === this.turn) {
        this.pages.update((pages) => pages + 1);
        this.found.set(found);
      }
    } catch {
      // El botón sigue ahí para volver a tocarlo.
    } finally {
      this.adding.set(false);
    }
  }

  /** Lo que ya se ve sigue sirviendo aunque se vaya la señal un momento. */
  async refresh(): Promise<void> {
    await this.follow();
    if (this.zone() === null) {
      return;
    }

    if (this.found() === null) {
      await this.search();
      return;
    }

    const turn = this.turn;
    const found = await this.read(this.pages()).catch(() => null);
    if (found !== null && turn === this.turn) {
      this.found.set(found);
    }
  }

  /** Quien se movió con la app abierta ve lo que le queda cerca ahora. La dirección que alguien escribió no se mueve. */
  private async follow(): Promise<void> {
    const zone = this.zone();
    if (zone?.name !== null) {
      return;
    }

    const now = await this.place.follow();
    if (now !== null && zone === this.zone() && distanceKm(zone.here, now.here) > MOVED_KM) {
      this.zone.set(now);
    }
  }

  /** Lo que ya sabemos de una tienda, para abrir su página sin esperar. */
  known(slug: string): StoreCard | null {
    return this.found()?.stores.find(({ store }) => store.slug === slug)?.store ?? null;
  }

  private async read(pages: number): Promise<Found> {
    const zone = this.zone();
    if (zone === null) {
      throw new Error('Falta saber dónde buscar.');
    }

    const wanted: Wanted = { text: this.text().trim(), craving: this.craving() };
    const lists = await Promise.all(
      Array.from({ length: pages }, (_, page) => this.api.find(zone, wanted, page * PAGE_SIZE)),
    );
    // Entre un pedazo y otro alguna pudo cambiar de lugar.
    const stores = new Map(
      lists.flatMap((list) => list.stores.map((found) => [found.store.slug, found] as const)),
    );
    const [{ total, inZone, city, cravings }] = lists;
    if (zone === this.zone()) {
      this.cravings.set(cravings);
      this.city.set(city);
    }

    return { ...wanted, stores: [...stores.values()], total, inZone };
  }
}
