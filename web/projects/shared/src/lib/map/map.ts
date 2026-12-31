import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Icon } from '../icon/icon';
import { MapPoint } from './map-point';
import { LiveMap, MapPin, MapView, OPEN_MAP } from './open-map';

/** Un mapa de calles. Si no se puede abrir, lo dice y la pantalla sigue sirviendo sin él. */
@Component({
  selector: 'al-map',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './map.css',
  template: `
    <div
      #box
      class="canvas"
      [class.still]="still()"
      [attr.role]="still() ? 'img' : 'application'"
      [attr.aria-label]="label()"
    ></div>
    @if (state() === 'opening') {
      <p class="note" role="status">Abriendo el mapa…</p>
    } @else if (state() === 'failed') {
      <p class="note" role="status">No se pudo abrir el mapa.</p>
    }
    @if (centerPin() && state() !== 'failed') {
      <svg class="pin" viewBox="0 0 44 54" aria-hidden="true">
        <path d="M22 51C11 39 4 30 4 20.500a18 18 0 0 1 36 0C40 30 33 39 22 51z" />
        <circle cx="22" cy="20.500" r="7" />
      </svg>
    }
    @if (state() === 'open') {
      @if (!still()) {
        <div class="zoom">
          <button type="button" class="key" aria-label="Acercar" (click)="zoomBy(1)">
            <al-icon name="plus" [size]="24" />
          </button>
          <button type="button" class="key" aria-label="Alejar" (click)="zoomBy(-1)">
            <al-icon name="minus" [size]="24" />
          </button>
        </div>
      }
      <p class="credit">
        <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>
        <a href="https://openmaptiles.org" target="_blank" rel="noopener">© OpenMapTiles</a>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener"
          >© OpenStreetMap</a
        >
      </p>
    }
  `,
})
export class MapCanvas {
  /** Qué se ve en él, para quien no lo ve. */
  readonly label = input.required<string>();
  readonly center = input.required<MapPoint>();
  readonly zoom = input(16);

  /** Solo se mira. */
  readonly still = input(false);

  /** Un pin fijo en medio: lo que se mueve es el mapa. */
  readonly centerPin = input(false);
  readonly pins = input<readonly MapPin[]>([]);

  /** Dónde está quien lo ve, si quiso decirlo. */
  readonly you = input<MapPoint | null>(null);

  /** Al abrirse y cada vez que se queda quieto. */
  readonly moved = output<MapView>();
  readonly picked = output<string>();

  protected readonly state = signal<'opening' | 'open' | 'failed'>('opening');
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly openMap = inject(OPEN_MAP);
  private readonly live = signal<LiveMap | null>(null);

  /** Con qué se abrió: no hay que volver a llevarlo ahí. */
  private shown = '';

  constructor() {
    let closed = false;
    inject(DestroyRef).onDestroy(() => {
      closed = true;
      this.live()?.close();
    });
    afterNextRender(() => {
      this.shown = this.where();
      void this.openMap({
        box: this.box().nativeElement,
        center: this.center(),
        zoom: this.zoom(),
        still: this.still(),
        moved: (view) => {
          if (!closed) {
            this.moved.emit(view);
          }
        },
        picked: (id) => {
          this.picked.emit(id);
        },
      })
        .then((live) => {
          if (closed) {
            live.close();
            return;
          }

          this.live.set(live);
          this.state.set('open');
        })
        .catch(() => {
          this.state.set('failed');
        });
    });
    effect(() => {
      this.live()?.setPins(this.pins());
    });
    effect(() => {
      this.live()?.setYou(this.you());
    });
    effect(() => {
      const [live, where] = [this.live(), this.where()];
      if (live !== null && where !== this.shown) {
        this.shown = where;
        live.show(
          untracked(() => this.center()),
          untracked(() => this.zoom()),
        );
      }
    });
  }

  protected zoomBy(steps: number): void {
    this.live()?.zoomBy(steps);
  }

  private where(): string {
    const { latitude, longitude } = this.center();
    return [latitude, longitude, this.zoom()].join();
  }
}
