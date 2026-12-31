import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  output,
  signal,
} from '@angular/core';
import { Icon } from 'shared';
import { problemText } from '../order/order-api';
import { Explorer } from './explorer';
import { StoreApi } from './store-api';
import { FoundPlace } from './store.types';

const MIN_LETTERS = 3;

/** Se espera a que dejen de escribir. */
const PAUSE_MS = 400;

/** Escribir dónde está, para quien no quiere o no puede dar su ubicación. */
@Component({
  selector: 'app-address-search',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      gap: 14px;
    }

    label {
      display: block;
      margin-bottom: 8px;
      font-size: 19px;
      font-weight: 700;
    }

    .input {
      min-height: 60px;
    }

    ul {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li button {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 14px;
      align-items: center;
      width: 100%;
      min-height: 64px;
      padding: 8px 16px;
      border-radius: var(--radius-m);
      text-align: left;
    }

    strong,
    small {
      display: block;
      line-height: 1.25;
      overflow-wrap: anywhere;
    }

    strong {
      font-size: 19px;
    }

    small {
      color: var(--gris);
      font-size: 16px;
      font-weight: 500;
    }

    [role='alert'] {
      font-weight: 700;
    }
  `,
  template: `
    <div>
      <label for="address">Escribe tu dirección</label>
      <input
        #box
        class="input"
        id="address"
        type="search"
        placeholder="Calle, colonia o ciudad"
        autocomplete="street-address"
        enterkeyhint="search"
        maxlength="80"
        (input)="type(box.value)"
        (keydown.enter)="box.blur(); search(box.value)"
      />
    </div>
    @if (problem(); as text) {
      <p role="alert">{{ text }}</p>
    } @else if (found(); as places) {
      @if (places.length > 0) {
        <ul aria-label="Direcciones encontradas">
          @for (place of places; track $index) {
            <li>
              <button type="button" class="key" (click)="picked.emit(place)">
                <al-icon name="pin" [size]="26" />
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
        <p role="status">No la encontramos. Prueba con tu colonia y tu ciudad.</p>
      }
    } @else if (searching()) {
      <p role="status">Buscando…</p>
    }
  `,
})
export class AddressSearch {
  readonly picked = output<FoundPlace>();

  private readonly api = inject(StoreApi);
  private readonly explorer = inject(Explorer);
  protected readonly found = signal<readonly FoundPlace[] | null>(null);
  protected readonly searching = signal(false);
  protected readonly problem = signal<string | null>(null);
  private pause: ReturnType<typeof setTimeout> | undefined;

  /** Solo cuenta la respuesta de lo último que se escribió. */
  private turn = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.pause);
    });
  }

  /** Lo que ya salió se queda mientras llega lo nuevo, para que la lista no brinque con cada letra. */
  protected type(text: string): void {
    clearTimeout(this.pause);
    this.pause = setTimeout(() => {
      void this.search(text);
    }, PAUSE_MS);
  }

  protected async search(text: string): Promise<void> {
    clearTimeout(this.pause);
    const turn = ++this.turn;
    const wanted = text.trim();
    this.problem.set(null);
    this.searching.set(wanted.length >= MIN_LETTERS);
    if (wanted.length < MIN_LETTERS) {
      this.found.set(null);
      return;
    }

    try {
      const found = await this.api.findPlaces(wanted, this.explorer.zone()?.here ?? null);
      if (turn === this.turn) {
        this.found.set(found);
      }
    } catch (error) {
      if (turn === this.turn) {
        this.problem.set(problemText(error));
      }
    }
  }
}
