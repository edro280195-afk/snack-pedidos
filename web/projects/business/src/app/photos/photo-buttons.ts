import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon } from 'shared';

/** "Tomar foto" abre la cámara; "Elegir foto" abre las que ya están en el equipo. */
@Component({
  selector: 'app-photo-buttons',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }

    label {
      position: relative;
      cursor: pointer;
    }

    @media (max-width: 599px) {
      label {
        flex: 1 1 auto;
      }
    }

    input {
      position: absolute;
      inset: 0;
      width: 100%;
      opacity: 0;
      cursor: pointer;
    }

    input::file-selector-button {
      cursor: pointer;
    }

    label:has(:focus-visible) {
      outline: 4px solid var(--azul);
      outline-offset: 2px;
    }
  `,
  template: `
    <label class="button">
      <al-icon name="camera" [size]="22" /> Tomar foto
      <input type="file" accept="image/*" capture="environment" (change)="pick($event)" />
    </label>
    <label class="button" [class.button-primary]="multiple()">
      <al-icon name="grid" [size]="22" /> {{ multiple() ? 'Elegir fotos' : 'Elegir foto' }}
      <input type="file" accept="image/*" [multiple]="multiple()" (change)="pick($event)" />
    </label>
  `,
})
export class PhotoButtons {
  readonly multiple = input(false);
  readonly picked = output<readonly File[]>();

  protected pick(event: Event): void {
    const field = event.target as HTMLInputElement;
    const files = Array.from(field.files ?? []);

    // Sin esto, elegir otra vez el mismo archivo no avisa.
    field.value = '';
    if (files.length > 0) {
      this.picked.emit(files);
    }
  }
}
