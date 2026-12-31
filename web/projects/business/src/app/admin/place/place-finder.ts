import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Help, Icon, MapCanvas, MapPoint, readMapPoint, round } from 'shared';
import { readProblem } from '../../api/problem';
import { PinSheet } from './pin-sheet';
import { FoundPlace, Placed } from './place.types';

const URL = '/api/admin/places';
const MIN_LETTERS = 3;

/** Se espera a que dejen de escribir. */
const PAUSE_MS = 400;

/** Dentro de un local la señal tarda. */
const LOCATE_TIMEOUT_MS = 20_000;

/** Qué tan cerca se abre el mapa: en la puerta, en la calle o en la colonia. */
const ZOOMS: Readonly<Record<FoundPlace['kind'], number>> = { spot: 18, street: 17, area: 15 };

/** Desde dónde se abre el mapa y, si salió de la búsqueda, qué lugar era. */
interface Opening {
  readonly start: MapPoint | null;
  readonly zoom: number;
  readonly place: FoundPlace | null;
}

/** Pone un lugar en el mapa: se busca, se acerca y una persona deja el pin exacto. */
@Component({
  selector: 'app-place-finder',
  imports: [Help, Icon, MapCanvas, PinSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      gap: 14px;
    }

    ul {
      display: grid;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li button {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 12px;
      align-items: center;
      width: 100%;
      min-height: 60px;
      padding: 8px 16px;
      border-radius: var(--radius-m);
      text-align: left;
    }

    li strong,
    li small {
      display: block;
      line-height: 1.25;
      overflow-wrap: anywhere;
    }

    li small {
      color: var(--gris);
      font-size: 16px;
      font-weight: 500;
    }

    al-map {
      height: 210px;
    }

    .ways {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
      gap: 12px;
    }

    .ways .button {
      padding: 0 16px;
      line-height: 1.2;
    }

    [role='alert'] {
      color: var(--rojo);
      font-weight: 700;
    }
  `,
  template: `
    <div class="field">
      <div class="ask">
        <label for="place-search">{{ ask() }}</label>
        <al-help [about]="ask()" [text]="help()" />
      </div>
      <input
        #text
        class="input"
        id="place-search"
        type="search"
        autocomplete="off"
        enterkeyhint="search"
        maxlength="300"
        [placeholder]="example()"
        (input)="type(text.value)"
        (keydown.enter)="$event.preventDefault(); search(text.value)"
      />
    </div>
    @if (problem(); as message) {
      <p role="alert">{{ message }}</p>
    }
    @if (found(); as places) {
      @if (places.length > 0) {
        <ul aria-label="Lugares encontrados">
          @for (place of places; track $index) {
            <li>
              <button type="button" class="key" (click)="choose(place)">
                <al-icon name="pin" [size]="24" />
                <span>
                  <strong>{{ place.title }}</strong>
                  {{ ' ' }}
                  <small>{{ place.detail }}</small>
                </span>
              </button>
            </li>
          }
        </ul>
      } @else {
        <p role="status">
          No lo encontramos. Busca la colonia o la ciudad: en el mapa lo dejas exacto.
        </p>
      }
    } @else if (searching()) {
      <p role="status">Buscando…</p>
    }
    @if (point(); as known) {
      <al-map label="Mapa con el pin" [center]="known" [still]="true" [centerPin]="true" />
    }
    <div class="ways">
      <button type="button" class="button" (click)="open(point())">
        <al-icon name="pin" [size]="24" />
        {{ point() ? 'Mover el pin' : 'Ponerlo en el mapa' }}
      </button>
      <button type="button" class="button" [disabled]="locating()" (click)="locate()">
        <al-icon name="tablet" [size]="24" />
        {{ locating() ? 'Buscando…' : 'Estoy aquí ahora' }}
      </button>
    </div>
    @if (opening(); as from) {
      <app-pin-sheet
        [heading]="pinHeading()"
        [start]="from.start"
        [startZoom]="from.zoom"
        (closed)="opening.set(null)"
        (placed)="place($event, from.place)"
      />
    }
  `,
})
export class PlaceFinder {
  readonly point = input.required<MapPoint | null>();
  readonly ask = input.required<string>();
  readonly help = input.required<string>();
  readonly example = input.required<string>();
  readonly pinHeading = input.required<string>();
  readonly placed = output<Placed>();

  private readonly http = inject(HttpClient);
  protected readonly found = signal<readonly FoundPlace[] | null>(null);
  protected readonly searching = signal(false);
  protected readonly locating = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly opening = signal<Opening | null>(null);
  private pause: ReturnType<typeof setTimeout> | undefined;

  /** Solo cuenta la respuesta de lo último que se escribió. */
  private turn = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.pause);
    });
  }

  protected type(text: string): void {
    clearTimeout(this.pause);
    this.turn++;
    this.problem.set(null);
    this.found.set(null);
    this.searching.set(text.trim().length >= MIN_LETTERS);
    this.pause = setTimeout(() => {
      void this.search(text);
    }, PAUSE_MS);
  }

  protected async search(text: string): Promise<void> {
    clearTimeout(this.pause);
    const turn = ++this.turn;
    this.found.set(null);
    this.problem.set(null);
    this.searching.set(false);
    const pasted = readMapPoint(text);
    if (pasted !== null) {
      this.open(pasted);
      return;
    }

    if (/^https?:/.test(text.trim())) {
      this.problem.set('Ese enlace no trae el punto. Mejor escribe la dirección.');
      return;
    }

    if (text.trim().length < MIN_LETTERS) {
      return;
    }

    this.searching.set(true);
    try {
      const params = { text: text.trim().slice(0, 80) };
      const found = await firstValueFrom(this.http.get<readonly FoundPlace[]>(URL, { params }));
      if (turn === this.turn) {
        this.found.set(found);
      }
    } catch (error: unknown) {
      if (turn === this.turn) {
        this.problem.set(readProblem(error).message);
      }
    } finally {
      if (turn === this.turn) {
        this.searching.set(false);
      }
    }
  }

  protected choose(place: FoundPlace): void {
    this.opening.set({ start: place, zoom: ZOOMS[place.kind], place });
  }

  protected open(start: MapPoint | null): void {
    this.opening.set({ start, zoom: 18, place: null });
  }

  protected locate(): void {
    this.locating.set(true);
    this.problem.set(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        this.locating.set(false);
        this.open({ latitude: round(coords.latitude), longitude: round(coords.longitude) });
      },
      () => {
        this.locating.set(false);
        this.problem.set('Este equipo no nos dio su ubicación. Busca la dirección.');
      },
      { enableHighAccuracy: true, timeout: LOCATE_TIMEOUT_MS },
    );
  }

  /** El punto vale desde ya. Qué hay ahí llega después, y si no llega no pasa nada. */
  protected async place(point: MapPoint, chosen: FoundPlace | null): Promise<void> {
    this.opening.set(null);
    this.found.set(null);
    this.placed.emit({ point, place: chosen, searched: chosen !== null });
    if (chosen === null) {
      const { latitude, longitude } = point;
      const place = await firstValueFrom(
        this.http.get<FoundPlace | null>(`${URL}/at`, { params: { latitude, longitude } }),
      ).catch(() => null);
      if (place !== null) {
        this.placed.emit({ point, place, searched: false });
      }
    }
  }
}
