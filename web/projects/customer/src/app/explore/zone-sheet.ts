import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { Icon, Sheet } from 'shared';
import { AddressSearch } from './address-search';
import { Explorer } from './explorer';
import { FoundPlace } from './store.types';

/** Cambiar desde dónde se buscan los antojos. */
@Component({
  selector: 'app-zone-sheet',
  imports: [AddressSearch, Icon, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .button {
      width: 100%;
    }

    [role='alert'] {
      margin-top: 14px;
      font-weight: 700;
    }

    app-address-search {
      margin-top: 26px;
    }
  `,
  template: `
    <al-sheet heading="¿Dónde estás?" [light]="true" (closed)="closed.emit()">
      <button
        type="button"
        class="button button-strong"
        [disabled]="explorer.locating()"
        (click)="locate()"
      >
        <al-icon name="pin" [size]="24" />
        {{ explorer.locating() ? 'Buscando dónde estás…' : 'Usar mi ubicación' }}
      </button>
      @if (explorer.refused()) {
        <p role="alert">Tu celular no nos dio la ubicación. Escribe tu dirección.</p>
      }
      <app-address-search (picked)="choose($event)" />
    </al-sheet>
  `,
})
export class ZoneSheet {
  readonly closed = output();

  protected readonly explorer = inject(Explorer);

  protected async locate(): Promise<void> {
    await this.explorer.locate();
    if (!this.explorer.refused()) {
      this.closed.emit();
    }
  }

  protected choose(place: FoundPlace): void {
    void this.explorer.choose(place);
    this.closed.emit();
  }
}
