import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Icon } from '../icon/icon';

/** Hoja sobre la pantalla. Usa el diálogo del navegador: atrapa el foco y se cierra con Escape. */
@Component({
  selector: 'al-sheet',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './sheet.css',
  template: `
    <dialog #dialog [class.wide]="wide()" [attr.aria-label]="heading()" (cancel)="onCancel($event)">
      <header>
        <h2>{{ heading() }}</h2>
        <button type="button" class="button" (click)="closed.emit()">
          <al-icon name="close" [size]="20" /> Cerrar
        </button>
      </header>
      <ng-content />
    </dialog>
  `,
})
export class Sheet {
  readonly heading = input.required<string>();

  /** Dos columnas en tableta. */
  readonly wide = input(false);
  readonly closed = output();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
    });
  }

  /** Lo cierra quien lo abrió, para que la pantalla y el diálogo nunca digan cosas distintas. */
  protected onCancel(event: Event): void {
    event.preventDefault();
    this.closed.emit();
  }
}
