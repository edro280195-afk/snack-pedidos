import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { MapArea, MapCanvas, MapPoint, MapView, round, Sheet } from 'shared';

/** Para quien todavía no busca nada: el país completo. */
const MEXICO: MapPoint = { latitude: 23.6, longitude: -102.5 };
const MEXICO_ZOOM = 4;

/** Desde más lejos, el pin tapa cuadras enteras. */
const WIDEST_DEGREES = 0.03;

/** El pin se queda en medio y lo que se mueve es el mapa: así el dedo nunca tapa la puerta. */
@Component({
  selector: 'app-pin-sheet',
  imports: [MapCanvas, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    al-map {
      height: clamp(260px, 56dvh, 560px);
      margin-top: 14px;
    }
  `,
  template: `
    <al-sheet [heading]="heading()" [wide]="true" (closed)="closed.emit()">
      <p>Mueve el mapa hasta que la punta del pin quede justo en la puerta.</p>
      <al-map
        label="Mapa para dejar el pin"
        [center]="center"
        [zoom]="zoom()"
        [centerPin]="true"
        (moved)="look($event)"
      />
      <div class="sheet-foot">
        <button
          type="button"
          class="button button-primary"
          [disabled]="ready() === null"
          (click)="confirm()"
        >
          {{ ready() === null ? 'Acerca más el mapa' : 'Aquí es' }}
        </button>
      </div>
    </al-sheet>
  `,
})
export class PinSheet {
  readonly heading = input.required<string>();

  /** Dónde empieza. Nulo para enseñar todo el país. */
  readonly start = input.required<MapPoint | null>();
  readonly startZoom = input(18);
  readonly closed = output();
  readonly placed = output<MapPoint>();

  protected readonly zoom = computed(() =>
    this.start() === null ? MEXICO_ZOOM : this.startZoom(),
  );
  private readonly at = linkedSignal(() => this.start());
  private readonly area = signal<MapArea | null>(null);

  /** Si el mapa no abre, sirve el punto con el que se llegó. */
  protected readonly ready = computed(() => {
    const area = this.area();
    return area !== null && area.east - area.west > WIDEST_DEGREES ? null : this.at();
  });

  protected get center(): MapPoint {
    return this.start() ?? MEXICO;
  }

  protected look({ center, area }: MapView): void {
    this.at.set(center);
    this.area.set(area);
  }

  protected confirm(): void {
    const point = this.ready();
    if (point !== null) {
      this.placed.emit({ latitude: round(point.latitude), longitude: round(point.longitude) });
    }
  }
}
