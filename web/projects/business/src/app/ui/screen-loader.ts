import { computed, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, NavigationError, Router } from '@angular/router';
import { filter, take } from 'rxjs';
import { Notices } from './notices';

/** Así lo dicen Chrome, Safari y Firefox. */
const NOT_DOWNLOADED = /dynamically imported module|importing a module script/i;

const RELOADED_AT = 'antojo.reloadedAt';
const RELOAD_AGAIN_MS = 60_000;

/**
 * En el navegador cada pantalla se descarga aparte. Si no se pudo es porque no hay internet, o porque se publicó una
 * versión nueva y los archivos de la que está abierta ya no existen.
 */
@Injectable({ providedIn: 'root' })
export class ScreenLoader {
  private readonly notices = inject(Notices);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly opened = signal(false);

  /** No abrió ni la primera pantalla: no hay nada más que mostrar. */
  readonly blank = signal(false);

  /** La primera pantalla se está descargando: sin decirlo, se vería vacía. */
  readonly opening = computed(() => !this.opened() && !this.blank());

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        take(1),
      )
      .subscribe(() => {
        this.opened.set(true);
        this.blank.set(false);
      });
  }

  async recover({ error, url }: Pick<NavigationError, 'error' | 'url'>): Promise<void> {
    if (!(error instanceof Error) || !NOT_DOWNLOADED.test(error.message)) {
      return;
    }

    if ((await this.hasInternet()) && this.mayReload()) {
      this.document.location.assign(url);
    } else if (this.opened()) {
      this.notices.warn('No se pudo abrir. Revisa tu internet y vuelve a tocar');
    } else {
      this.blank.set(true);
    }
  }

  retry(): void {
    this.document.location.reload();
  }

  private async hasInternet(): Promise<boolean> {
    try {
      return (await fetch('/', { method: 'HEAD', cache: 'no-store' })).ok;
    } catch {
      return false;
    }
  }

  /** Una vez por minuto: si recargar no lo arregla, insistir tampoco. */
  private mayReload(): boolean {
    const now = Date.now();
    if (now - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < RELOAD_AGAIN_MS) {
      return false;
    }

    sessionStorage.setItem(RELOADED_AT, String(now));
    return true;
  }
}
