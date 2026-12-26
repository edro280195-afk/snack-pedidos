import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { Icon } from 'shared';
import { Sheet } from '../ui/sheet';
import { Sounds } from './sounds';
import { LOUDEST, Station } from './station';
import { KitchenSound } from './tickets';

const NAMES: readonly { readonly sound: KitchenSound; readonly name: string }[] = [
  { sound: 'order', name: 'Pedido nuevo' },
  { sound: 'change', name: 'Un cambio' },
  { sound: 'request', name: 'Un cliente pide' },
];

/** Qué tan fuerte suena esta tableta, y a qué suena cada aviso. */
@Component({
  selector: 'app-sound-sheet',
  imports: [Icon, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .volume {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      gap: 16px;
      align-items: center;
    }

    .button {
      min-height: 72px;
      font-size: 19px;
    }

    .level {
      display: flex;
      gap: 6px;
      align-items: end;
    }

    .level i {
      width: 14px;
      border-radius: 4px;
      background: var(--linea);
    }

    .level .on {
      background: var(--tinta);
    }

    .now {
      margin: 12px 0 28px;
      font-size: 19px;
      font-weight: 800;
      text-align: center;
    }

    h3 {
      margin-bottom: 12px;
      font: 700 19px/1.3 var(--font-text);
    }

    .samples {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
    }

    .samples .button {
      padding: 0 12px;
    }
  `,
  template: `
    <app-sheet heading="Sonido" (closed)="closed.emit()">
      <div class="volume">
        <button type="button" class="button" [disabled]="volume() === 0" (click)="softer()">
          <al-icon name="minus" [size]="26" /> Más bajo
        </button>
        <span class="level" aria-hidden="true">
          @for (step of steps; track step) {
            <i [class.on]="step <= volume()" [style.height.px]="12 + step * 9"></i>
          }
        </span>
        <button type="button" class="button" [disabled]="volume() === loudest" (click)="louder()">
          <al-icon name="plus" [size]="26" /> Más alto
        </button>
      </div>
      <p class="now" role="status">
        {{ volume() === 0 ? 'Sin sonido' : 'Volumen ' + volume() + ' de ' + loudest }}
      </p>
      <h3>Así suena cada aviso</h3>
      <div class="samples">
        @for (entry of names; track entry.sound) {
          <button
            type="button"
            class="button"
            [disabled]="volume() === 0"
            (click)="sounds.play(entry.sound)"
          >
            {{ entry.name }}
          </button>
        }
      </div>
    </app-sheet>
  `,
})
export class SoundSheet {
  readonly closed = output();

  private readonly station = inject(Station);
  protected readonly sounds = inject(Sounds);
  protected readonly names = NAMES;
  protected readonly loudest = LOUDEST;
  protected readonly steps = Array.from({ length: LOUDEST }, (_, index) => index + 1);
  protected readonly volume = computed(() => this.station.settings().volume);

  protected louder(): void {
    this.station.louder();
    this.sounds.play('order');
  }

  protected softer(): void {
    this.station.softer();
    this.sounds.play('order');
  }
}
