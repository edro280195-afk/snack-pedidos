import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { APP_NAME, Icon } from 'shared';
import { ArtTiles } from '../menu/art-tiles';
import { cravingTiles } from './cravings';
import { Explorer } from './explorer';
import { listStore, openFirst } from './store-status';
import { StoreRow } from './store-row';
import { StoreTile } from './store-tile';
import { ZoneSheet } from './zone-sheet';

/** Se espera a que dejen de escribir. */
const PAUSE_MS = 350;

/** Con uno solo no hay entre qué elegir. */
const FEWEST_CRAVINGS = 2;

/** Las tiendas de alrededor: primero las abiertas, con su portada, y luego las que abren más tarde. */
@Component({
  selector: 'app-store-feed',
  imports: [ArtTiles, Icon, StoreRow, StoreTile, ZoneSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './store-feed.css',
  template: `
    <header>
      <div class="bar">
        <button type="button" class="key place" (click)="choosing.set(true)">
          <al-icon name="pin" [size]="26" />
          <span>
            <small>Cerca de</small>
            {{ explorer.placeName() ?? 'ti' }}
          </span>
          <al-icon class="down" name="next" [size]="18" />
        </button>
        <img src="favicon.svg" width="48" height="48" [alt]="appName" />
      </div>
      <h1>¿Qué se te antoja?</h1>
      <div class="find">
        <div class="ask" role="search">
          <al-icon name="search" [size]="24" />
          <input
            #box
            class="input"
            type="search"
            aria-label="Busca una tienda o un antojo"
            placeholder="Buscar"
            autocomplete="off"
            enterkeyhint="search"
            maxlength="80"
            [value]="explorer.text()"
            (input)="type(box.value)"
            (keydown.enter)="box.blur(); now(box.value)"
          />
        </div>
        @if (hasStores()) {
          <button type="button" class="key map" (click)="mapAsked.emit()">
            <al-icon name="map" [size]="24" /> Ver mapa
          </button>
        }
      </div>
    </header>
    <main>
      <ng-content />
      @if (cravings().length >= FEWEST_CRAVINGS) {
        <app-art-tiles
          role="group"
          aria-label="Antojos"
          [toggles]="true"
          [tiles]="cravings()"
          [chosen]="explorer.craving()"
          (picked)="toggle($event)"
        />
      }
      @if (explorer.problem(); as text) {
        <section class="empty" role="alert">
          <h2>{{ text }}</h2>
          <button type="button" class="button" (click)="explorer.search()">Reintentar</button>
        </section>
      } @else if (explorer.found(); as found) {
        @if (found.inZone === 0) {
          <section class="empty" role="status">
            <h2>Todavía no llegamos a tu zona</h2>
            <p>Muy pronto vas a encontrar antojos aquí.</p>
            <button type="button" class="button" (click)="choosing.set(true)">
              Buscar en otra dirección
            </button>
          </section>
        } @else if (found.total === 0) {
          <section class="empty" role="status">
            <h2>{{ nothing() }}</h2>
            <button type="button" class="button" (click)="clear()">Ver todas las tiendas</button>
          </section>
        } @else {
          @if (open().length > 0) {
            <section aria-labelledby="open">
              <h2 id="open">Abiertas ahora</h2>
              <ul class="tiles">
                @for (listed of open(); track listed.store.slug) {
                  <li><app-store-tile [listed]="listed" /></li>
                }
              </ul>
            </section>
          }
          @if (closed().length > 0) {
            <section aria-labelledby="closed">
              <h2 id="closed">
                {{ open().length > 0 ? 'Cerradas ahorita' : 'Ahorita están cerradas' }}
              </h2>
              <ul class="rows">
                @for (listed of closed(); track listed.store.slug) {
                  <li><app-store-row [listed]="listed" /></li>
                }
              </ul>
            </section>
          }
          @if (explorer.hasMore()) {
            <button
              type="button"
              class="button more"
              [disabled]="explorer.adding()"
              (click)="explorer.more()"
            >
              {{ explorer.adding() ? 'Buscando…' : 'Ver más tiendas' }}
            </button>
          }
        }
      } @else {
        <div class="loading" role="status">
          <span class="hidden">Buscando antojos…</span>
          @for (one of [1, 2, 3]; track one) {
            <i></i>
          }
        </div>
      }
      <ng-content select="[after]" />
    </main>
    @if (choosing()) {
      <app-zone-sheet (closed)="choosing.set(false)" />
    }
  `,
})
export class StoreFeed {
  /** La hora: de ella depende cuál está abierta. */
  readonly time = input.required<number>();
  readonly mapAsked = output();

  protected readonly explorer = inject(Explorer);
  protected readonly appName = APP_NAME;
  protected readonly FEWEST_CRAVINGS = FEWEST_CRAVINGS;
  protected readonly choosing = signal(false);
  protected readonly cravings = computed(() => cravingTiles(this.explorer.cravings()));
  protected readonly hasStores = computed(() => (this.explorer.found()?.inZone ?? 0) > 0);
  private readonly listed = computed(() => {
    const here = this.explorer.zone()?.here ?? null;
    return openFirst(
      (this.explorer.found()?.stores ?? []).map((store) => listStore(store, here, this.time())),
    );
  });
  protected readonly open = computed(() => this.listed().filter(({ status }) => status.open));
  protected readonly closed = computed(() => this.listed().filter(({ status }) => !status.open));
  protected readonly nothing = computed(() => {
    const text = this.explorer.found()?.text;
    return text ? `Nadie por aquí tiene "${text}"` : 'Nadie por aquí tiene eso';
  });
  private pause: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.pause);
    });
  }

  protected type(text: string): void {
    clearTimeout(this.pause);
    this.pause = setTimeout(() => {
      this.now(text);
    }, PAUSE_MS);
  }

  protected now(text: string): void {
    clearTimeout(this.pause);
    void this.explorer.look({ text });
  }

  protected toggle(craving: string): void {
    void this.explorer.look({ craving: craving === this.explorer.craving() ? null : craving });
  }

  protected clear(): void {
    void this.explorer.look({ text: '', craving: null });
  }
}
