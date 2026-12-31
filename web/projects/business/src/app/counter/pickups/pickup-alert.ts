import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { keepAwake } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { PickupBar } from './pickup-bar';
import { PickupDesk } from './pickup-desk';

/** Estas pantallas ya se mantienen al día solas. */
const LIVE_PAGES = ['/mostrador', '/asistencia'];

/** En una hoja de estilos: cuánto ocupa el aviso, para que nada de lo que va pegado abajo quede detrás. */
const HEIGHT = '--pickup-bar';
const USUAL_HEIGHT = 90;

/**
 * Mostrador ya trae el aviso de lo que se ordena desde la app. Esto lo lleva a todo lo demás en esa misma tableta: Inicio,
 * Administrar o "¿Quién eres?". Va al pie de la página y ocupa su lugar: nada se mueve al llegar ni queda tapado.
 */
@Component({
  selector: 'app-pickup-alert',
  imports: [PickupBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.over-tabs]': 'inAdmin()' },
  styles: `
    :host {
      position: sticky;
      bottom: 0;
      z-index: 6;
      display: block;
    }

    /* En celular, Administrar tiene su barra al pie. */
    @media (max-width: 899px) {
      :host(.over-tabs) {
        bottom: calc(74px + env(safe-area-inset-bottom));
      }
    }
  `,
  template: `
    @if (isShown()) {
      <app-pickup-bar />
    }
  `,
})
export class PickupAlert {
  private readonly shop = inject(ShopStore);
  private readonly desk = inject(PickupDesk);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly inAdmin = computed(() => this.url().startsWith('/administrar'));

  /** Cocina en esta misma tableta es otra pantalla completa, sin la barra de Mostrador. */
  private readonly hasOwnBar = computed(
    () => this.url().startsWith('/mostrador') && !this.url().startsWith('/mostrador/cocina'),
  );
  protected readonly isShown = computed(() => !this.hasOwnBar() && this.desk.waiting().length > 0);
  private readonly isLivePage = computed(() =>
    LIVE_PAGES.some((page) => this.url().startsWith(page)),
  );
  private readonly isOpen = computed(() => (this.shop.state()?.day ?? null) !== null);

  constructor() {
    // La app instalada está al día desde que se abre. Un navegador, solo mientras alguien lo pide.
    if (!this.shop.worksOffline) {
      effect(() => {
        if (!this.isLivePage()) {
          untracked(() => void this.shop.start());
        }
      });
      inject(DestroyRef).onDestroy(() => {
        if (!untracked(this.isLivePage)) {
          this.shop.stop();
        }
      });
    }

    // Dormida no suena, y al minuto sin señal los clientes ya no podrían ordenar.
    effect((onCleanup) => {
      if (this.isOpen()) {
        onCleanup(keepAwake());
      }
    });

    const { style } = document.documentElement;
    const { nativeElement: own } = inject<ElementRef<HTMLElement>>(ElementRef);
    effect((onCleanup) => {
      if (!this.isShown()) {
        return;
      }

      // En un celular angosto el texto ocupa más renglones.
      const measure = (): void => {
        style.setProperty(HEIGHT, `${String(own.offsetHeight || USUAL_HEIGHT)}px`);
      };
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
      measure();
      observer?.observe(own);
      onCleanup(() => {
        observer?.disconnect();
        style.removeProperty(HEIGHT);
      });
    });
  }
}
