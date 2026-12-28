import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SafeStore } from '../session/safe-store';
import { PlatformMe } from './platform-types';

/** La sesión del panel. No tiene nada que ver con la de una tienda: pueden convivir en el mismo navegador. */
@Injectable({ providedIn: 'root' })
export class PlatformSession {
  private readonly http = inject(HttpClient);
  private readonly current = signal<PlatformMe | null>(null);
  readonly me = this.current.asReadonly();

  /** Vacío si no ha entrado, o si no se pudo preguntar. */
  async load(): Promise<PlatformMe | null> {
    try {
      this.current.set(await firstValueFrom(this.http.get<PlatformMe>('/api/platform/me')));
    } catch {
      this.current.set(null);
    }

    return this.current();
  }

  async signIn(username: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/platform/login', { username, password }));
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await firstValueFrom(
      this.http.post('/api/platform/password', { currentPassword, newPassword }),
    );
  }

  async signOut(): Promise<void> {
    await firstValueFrom(this.http.post('/api/platform/logout', null));
    this.current.set(null);
  }
}

export const PLATFORM_SIGN_IN = '/plataforma/entrar';

/** El panel vive en el navegador. En la app instalada en una tableta no existe. */
export const browserGuard: CanActivateFn = () =>
  inject(SafeStore, { optional: true }) === null || inject(Router).parseUrl('/');

export const platformGuard: CanActivateFn = async () => {
  const session = inject(PlatformSession);
  const router = inject(Router);
  const me = await session.load();
  if (me === null) {
    return router.parseUrl(PLATFORM_SIGN_IN);
  }

  return !me.mustChangePassword || router.parseUrl('/plataforma/contrasena');
};

export const platformPasswordGuard: CanActivateFn = async () => {
  const session = inject(PlatformSession);
  const router = inject(Router);
  return (await session.load()) !== null || router.parseUrl(PLATFORM_SIGN_IN);
};
