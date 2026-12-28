import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { Icon } from 'shared';
import { HeaderActions } from './header-action';

/** A dónde regresa la flecha. */
export interface BackLink {
  readonly path: string;
  readonly name: string;
  readonly query?: Params;
}

const HOME: BackLink = { path: '/', name: 'Inicio' };

/**
 * Regresar, título y acción principal en un solo renglón que no se va al deslizar.
 * Así "Agregar" siempre está a la mano y nunca queda encima de la lista.
 */
@Component({
  selector: 'app-page-header',
  imports: [Icon, NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* Sin caja propia: el encabezado se queda arriba hasta que acaba la página, no hasta que acaba él. */
    :host {
      display: contents;
    }

    header {
      position: sticky;
      top: 0;
      z-index: 4;
      display: flex;
      align-items: center;
      gap: 16px;
      min-height: 92px;
      margin: 0 calc(-1 * var(--page-side, 0px)) 12px;
      padding: 16px var(--page-side, 0px) 14px;
      background: var(--piso);
    }

    /* La lista se desvanece al pasar por debajo. */
    header::after {
      position: absolute;
      inset: 100% 0 auto;
      height: 12px;
      background: linear-gradient(var(--piso), transparent);
      content: '';
      pointer-events: none;
    }

    h1 {
      flex: 1;
      min-width: 0;
      font-size: 38px;
      line-height: 1.1;
      overflow-wrap: break-word;
    }

    .back {
      flex: none;
    }

    .home {
      display: none;
    }

    @media (max-width: 899px) {
      header {
        gap: 10px;
        min-height: 72px;
        padding-block: 10px 12px;
      }

      h1 {
        font-size: 30px;
      }

      .home {
        display: inline-flex;
      }
    }

    @media (max-width: 599px) {
      header {
        gap: 12px;
      }

      h1 {
        font-size: 26px;
      }

      .back {
        width: 48px;
        min-height: 48px;
        padding: 0;
      }
    }

    /* En los celulares más angostos el título cabe sin partir la palabra. */
    @media (max-width: 359px) {
      header {
        gap: 8px;
      }

      h1 {
        font-size: 22px;
      }
    }
  `,
  template: `
    <header>
      @if (back(); as target) {
        <a
          class="button back"
          [class.home]="target === home"
          [routerLink]="target.path"
          [queryParams]="target.query"
        >
          <al-icon name="back" [size]="22" /> <span class="phone-hidden">{{ target.name }}</span>
        </a>
      }
      <h1>{{ heading() }}</h1>
      <ng-content />
      <ng-container [ngTemplateOutlet]="actions?.current() ?? null" />
    </header>
  `,
})
export class PageHeader {
  readonly heading = input.required<string>();

  /** Nulo en la primera pantalla, que no tiene a dónde regresar. "Inicio" se quita en tableta: ya está en la barra. */
  readonly back = input<BackLink | null>(HOME);
  protected readonly home = HOME;
  protected readonly actions = inject(HeaderActions, { optional: true });
}
