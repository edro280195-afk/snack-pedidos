import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Brand, Icon } from 'shared';
import { Explorer } from './explorer';
import { ZoneSheet } from './zone-sheet';

/** La primera vez: para qué sirve y dónde está. El celular pregunta hasta que alguien toca el botón. */
@Component({
  selector: 'app-zone-welcome',
  imports: [Brand, Icon, ZoneSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './zone-welcome.css',
  template: `
    <header><al-brand /></header>
    <ng-content />
    <section>
      <div class="show" aria-hidden="true">
        @for (drawing of SHOWN; track drawing) {
          <img alt="" width="480" height="480" [src]="'arte/' + drawing + '-480.webp'" />
        }
      </div>
      <h1>Antojos cerca de ti</h1>
      <p class="why">Dinos dónde estás y te enseñamos lo que te queda más cerca.</p>
      <div class="ways">
        <button
          type="button"
          class="button button-primary"
          [disabled]="explorer.locating()"
          (click)="locate()"
        >
          <al-icon name="pin" [size]="24" />
          {{ explorer.locating() ? 'Buscando dónde estás…' : 'Usar mi ubicación' }}
        </button>
        <button type="button" class="button" (click)="choosing.set(true)">
          Escribir mi dirección
        </button>
      </div>
      <p class="promise">Tu ubicación exacta no sale de tu celular.</p>
    </section>
    @if (choosing()) {
      <app-zone-sheet (closed)="choosing.set(false)" />
    }
  `,
})
export class ZoneWelcome {
  protected readonly explorer = inject(Explorer);
  protected readonly choosing = signal(false);
  protected readonly SHOWN = ['elote-en-vaso', 'fresas', 'papas', 'chamoyada', 'nachos'];

  /** Si el celular no la da, de una vez se puede escribir. */
  protected async locate(): Promise<void> {
    await this.explorer.locate();
    this.choosing.set(this.explorer.refused());
  }
}
