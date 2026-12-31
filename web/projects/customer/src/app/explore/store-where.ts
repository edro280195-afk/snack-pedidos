import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MapCanvas } from 'shared';
import { StoreHours } from '../hours/store-hours';
import { StoreCard } from './store.types';
import { whenSeen } from './when-seen';

/** Dónde queda la tienda y a qué hora abre. El mapa se baja hasta que alguien llega a verlo. */
@Component({
  selector: 'app-store-where',
  imports: [MapCanvas, StoreHours],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }

    h2 {
      font-size: 28px;
    }

    p {
      font-size: 19px;
      overflow-wrap: anywhere;
    }

    .map {
      height: 220px;
      border-radius: var(--radius-l);
      background: var(--agua-suave);
    }

    al-map {
      height: 100%;
    }
  `,
  template: `
    <h2>Dónde está</h2>
    <p>{{ store().address }}, {{ store().city }}</p>
    <div class="map">
      @if (seen()) {
        <al-map
          [label]="'Mapa: ' + store().address"
          [center]="store()"
          [still]="true"
          [centerPin]="true"
        />
      }
    </div>
    <app-store-hours heading="Horario" [business]="store().slug" />
  `,
})
export class StoreWhere {
  readonly store = input.required<StoreCard>();
  protected readonly seen = whenSeen();
}
