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
    <dialog
      #dialog
      [class.wide]="wide()"
      [attr.aria-label]="heading()"
      (cancel)="onCancel($event)"
      [attr.closedby]="light() ? 'any' : null"
    >
      <header>
        <ng-content select="[sheetLead]" />
        <h2 #title tabindex="-1">{{ heading() }}</h2>
        <button #close type="button" class="button" (click)="closed.emit()">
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

  /** Tocar fuera también la cierra. Solo donde no se pierde nada escrito. */
  readonly light = input(false);
  readonly closed = output();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');
  private readonly close = viewChild.required<ElementRef<HTMLElement>>('close');

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      // El navegador enfoca lo primero que se toca: se anuncia el título, no "Cerrar".
      if (document.activeElement === this.close().nativeElement) {
        this.title().nativeElement.focus();
      }
    });
  }

  /** Lo cierra quien lo abrió, para que la pantalla y el diálogo nunca digan cosas distintas. */
  protected onCancel(event: Event): void {
    event.preventDefault();
    this.closed.emit();
  }
}
