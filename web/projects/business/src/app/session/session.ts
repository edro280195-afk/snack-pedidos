import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { BusinessOption, Me, Permission } from '../api/types';
import { startPath } from './start-path';

const NOBODY: Me = { business: null, device: null, person: null };

/** Quién está usando la app, en qué equipo y en qué negocio. El servidor es quien lo sabe. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly current = signal<Me>(NOBODY);
  private readonly status = signal<'loading' | 'offline' | 'ready'>('loading');
  private markLoaded: () => void = () => undefined;
  private readonly loaded = new Promise<void>((resolve) => {
    this.markLoaded = resolve;
  });

  /** Solo en memoria y solo hasta crear la definitiva. */
  private temporaryPassword: string | null = null;

  readonly state = this.status.asReadonly();
  readonly me = this.current.asReadonly();
  readonly business = computed(() => this.current().business);
  readonly device = computed(() => this.current().device);
  readonly person = computed(() => this.current().person);

  constructor() {
    void this.load();
  }

  /** Las guardias esperan aquí. Si no hay internet, siguen esperando hasta que alguien toque Reintentar. */
  whenLoaded(): Promise<void> {
    return this.loaded;
  }

  async load(): Promise<void> {
    this.status.set('loading');
    try {
      await this.refresh();
      this.status.set('ready');
      this.markLoaded();
    } catch {
      this.status.set('offline');
    }
  }

  async refresh(): Promise<void> {
    this.current.set(await firstValueFrom(this.http.get<Me>('/api/auth/me')));
  }

  can(permission: Permission): boolean {
    return this.person()?.permissions.includes(permission) ?? false;
  }

  /** Regresa los negocios entre los que hay que elegir, o una lista vacía si ya entró. */
  async signIn(
    username: string,
    password: string,
    remember: boolean,
  ): Promise<readonly BusinessOption[]> {
    const { businesses } = await firstValueFrom(
      this.http.post<{ businesses: BusinessOption[] }>('/api/auth/login', {
        username,
        password,
        remember,
      }),
    );
    this.temporaryPassword = password;
    if (businesses.length === 0) {
      await this.refresh();
      this.forgetUnlessTemporary();
    }

    return businesses;
  }

  async chooseBusiness(businessId: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/select-business', { businessId }));
    await this.refresh();
    this.forgetUnlessTemporary();
  }

  async enterPin(staffMemberId: string, pin: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/pin', { staffMemberId, pin }));
    await this.refresh();
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await firstValueFrom(
      this.http.post('/api/auth/change-password', { currentPassword, newPassword }),
    );
    await this.refresh();
  }

  /** La contraseña temporal recién escrita, para no pedirla dos veces. Se entrega una sola vez. */
  takeTemporaryPassword(): string | null {
    const password = this.temporaryPassword;
    this.temporaryPassword = null;
    return password;
  }

  async signOut(): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/logout', null));
    await this.goToStart();
  }

  /** La sesión cambió por fuera: la desactivaron, venció o se desvinculó el equipo. */
  async recover(): Promise<void> {
    try {
      await this.goToStart();
    } catch {
      this.status.set('offline');
    }
  }

  async goToStart(): Promise<void> {
    await this.refresh();
    await this.router.navigateByUrl(startPath(this.current()));
  }

  private forgetUnlessTemporary(): void {
    if (!this.person()?.mustChangePassword) {
      this.temporaryPassword = null;
    }
  }
}
