import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AppProblem } from '../api/problem';
import { BusinessOption, Me, MePerson, Permission } from '../api/types';
import { OfflineAccess, Proof } from './offline-access';
import { SafeStore } from './safe-store';
import { startPath } from './start-path';

const NOBODY: Me = { business: null, device: null, person: null, plan: null };
const STORED_AS = 'sesion';

/** Cada cuánto se vuelve a intentar solo cuando no hay con qué seguir. En una tele nadie va a tocar "Reintentar". */
const TRY_AGAIN_MS = 10_000;

/** Sin nada guardado hay que esperar, pero una pregunta que nadie contesta no puede detener la tele para siempre. */
const GIVE_UP_MS = 30_000;

/** Con algo guardado con qué seguir, no se espera más que esto a un servidor que no contesta. */
const PATIENCE_MS = 4_000;

/** Lo que recuerda la app instalada para abrir sin internet. */
interface Remembered {
  readonly me: Me;
  readonly standIn: StandIn | null;
}

/** Quién tomó la tableta sin que la API se enterara. Vacío si alguien salió y nadie ha entrado. */
interface StandIn {
  readonly person: MePerson | null;
}

/** Quién está usando la app, en qué equipo y en qué negocio. El servidor es quien lo sabe. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly safe = inject(SafeStore, { optional: true });
  private readonly offline = inject(OfflineAccess);

  /** Lo último que dijo la API. */
  private readonly confirmed = signal<Me>(NOBODY);
  private readonly standIn = signal<StandIn | null>(null);
  /** Se abrió con lo guardado, o alguien entró o salió, y la API todavía no lo sabe. */
  private isBehind = false;
  private catching: Promise<void> | null = null;
  private tryingAgain: ReturnType<typeof setTimeout> | undefined;
  private readonly status = signal<'loading' | 'offline' | 'ready'>('loading');
  private markLoaded: () => void = () => undefined;
  private readonly loaded = new Promise<void>((resolve) => {
    this.markLoaded = resolve;
  });

  /** Solo en memoria y solo hasta crear la definitiva. */
  private temporaryPassword: string | null = null;

  readonly state = this.status.asReadonly();
  readonly me = computed((): Me => {
    const standIn = this.standIn();
    return standIn === null ? this.confirmed() : { ...this.confirmed(), person: standIn.person };
  });
  readonly business = computed(() => this.me().business);
  readonly device = computed(() => this.me().device);
  readonly person = computed(() => this.me().person);

  /** Entró sin internet: la API todavía no sabe que es esa persona. */
  readonly unconfirmed = computed(() => (this.standIn()?.person ?? null) !== null);

  constructor() {
    void this.load();
  }

  /** Las guardias esperan aquí. Si no hay internet, siguen esperando hasta que vuelva. */
  whenLoaded(): Promise<void> {
    return this.loaded;
  }

  /** @param quietly Sin quitar de la pantalla el aviso de que no hay conexión. */
  async load(quietly = false): Promise<void> {
    clearTimeout(this.tryingAgain);
    if (!quietly) {
      this.status.set('loading');
    }

    const remembered = this.recall();
    try {
      await this.refresh(remembered !== null);
    } catch {
      if (remembered === null) {
        this.waitForInternet();
        return;
      }

      this.confirmed.set(remembered.me);
      this.standIn.set(remembered.standIn);
      this.isBehind = true;
    }

    this.status.set('ready');
    this.markLoaded();
  }

  async refresh(canGoOn = false): Promise<void> {
    const me = await firstValueFrom(
      this.http.get<Me>('/api/auth/me', { timeout: canGoOn ? PATIENCE_MS : GIVE_UP_MS }),
    );
    this.confirmed.set(me);
    if (me.device === null) {
      this.standIn.set(null);
      await this.offline.forget();
    }

    await this.remember();
  }

  /**
   * Volvió el internet. A quien entró sin él no se le saca: la sesión que hubiera quedado de otra persona se cierra y
   * la pantalla le pide su PIN cuando pueda.
   */
  catchUp(): Promise<void> {
    if (this.isBehind) {
      this.catching ??= this.settle().finally(() => {
        this.catching = null;
      });
    }

    return this.catching ?? Promise.resolve();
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
      await this.enter({ password });
      this.forgetUnlessTemporary();
    }

    return businesses;
  }

  async chooseBusiness(businessId: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/select-business', { businessId }));
    await this.enter(this.temporaryPassword === null ? null : { password: this.temporaryPassword });
    this.forgetUnlessTemporary();
  }

  async enterPin(staffMemberId: string, pin: string): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post('/api/auth/pin', { staffMemberId, pin }, this.patience()),
      );
    } catch (error: unknown) {
      if (!this.canGoOnWithout(error)) {
        throw error;
      }

      await this.goOnAs(await this.offline.verify(staffMemberId, { pin }));
      return;
    }

    await this.enter({ pin });
  }

  /** ¿Quien tiene la tableta es quien entró? Sin internet se compara con lo que la tableta recuerda. */
  async confirm(proof: Proof): Promise<void> {
    const person = this.person();
    if (person === null) {
      throw new AppProblem('sign_in_required', 'Entra otra vez');
    }

    if (this.unconfirmed()) {
      if (!('pin' in proof)) {
        await this.offline.verify(person.id, proof);
        return;
      }

      // De paso la API se entera de quién es.
      await this.enterPin(person.id, proof.pin);
      return;
    }

    try {
      await firstValueFrom(this.http.post('/api/auth/confirm', proof, this.patience()));
    } catch (error: unknown) {
      if (!this.canGoOnWithout(error)) {
        throw error;
      }

      await this.offline.verify(person.id, proof);
      return;
    }

    void this.offline.remember(person, proof);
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
    try {
      await firstValueFrom(this.http.post('/api/auth/logout', null, this.patience()));
      this.standIn.set(null);
      await this.refresh(this.safe !== null);
    } catch (error: unknown) {
      if (!this.canGoOnWithout(error)) {
        throw error;
      }

      await this.goOnAs(null);
    }

    await this.router.navigateByUrl(startPath(this.me()));
  }

  /** La sesión cambió por fuera: la desactivaron, venció o se desvinculó el equipo. */
  async recover(): Promise<void> {
    const wasUnconfirmed = this.unconfirmed();
    try {
      await this.refresh();
    } catch (error: unknown) {
      if (!this.canGoOnWithout(error)) {
        this.waitForInternet();
      }

      return;
    }

    // A quien entró sin internet la API no lo conoce: es lo normal hasta que ponga su PIN.
    if (!(wasUnconfirmed && this.unconfirmed())) {
      await this.router.navigateByUrl(startPath(this.me()));
    }
  }

  async goToStart(): Promise<void> {
    await this.refresh();
    await this.router.navigateByUrl(startPath(this.me()));
  }

  private waitForInternet(): void {
    this.status.set('offline');
    clearTimeout(this.tryingAgain);
    this.tryingAgain = setTimeout(() => void this.load(true), TRY_AGAIN_MS);
  }

  private async enter(proof: Proof | null): Promise<void> {
    this.standIn.set(null);
    await this.refresh();
    const { person, device } = this.confirmed();
    if (person !== null && device !== null && proof !== null) {
      void this.offline.remember(person, proof);
    }
  }

  /** Alguien tomó la tableta, o la dejó, sin que la API se entere. */
  private async goOnAs(person: MePerson | null): Promise<void> {
    this.standIn.set({ person });
    this.isBehind = true;
    await this.remember();
  }

  private async settle(): Promise<void> {
    const before = this.me();
    try {
      if (this.standIn() !== null && this.confirmed().person !== null) {
        await firstValueFrom(this.http.post('/api/auth/logout', null));
      }

      await this.refresh();
    } catch {
      // La siguiente señal lo vuelve a intentar.
      return;
    }

    this.isBehind = false;
    if (this.standIn() !== null && this.person() === null) {
      this.standIn.set(null);
    } else if (this.person() === null && this.device() !== null && before.person !== null) {
      // Su sesión venció mientras no había internet: sigue trabajando y pone su PIN cuando pueda.
      this.standIn.set({ person: before.person });
    }

    await this.remember();
  }

  /** En la app instalada, que no haya internet no detiene a nadie en una tableta ya vinculada. */
  canGoOnWithout(error: unknown): boolean {
    return (
      this.safe !== null &&
      this.device() !== null &&
      error instanceof HttpErrorResponse &&
      error.status === 0
    );
  }

  /** Con cuánta calma se espera a la API. Si aquí se puede seguir sin ella, poca. */
  patience(): { readonly timeout?: number } {
    return this.safe === null ? {} : { timeout: PATIENCE_MS };
  }

  private recall(): Remembered | null {
    const text = this.safe?.read(STORED_AS) ?? null;
    return text === null ? null : (JSON.parse(text) as Remembered);
  }

  private async remember(): Promise<void> {
    const me = this.confirmed();
    const remembered: Remembered = { me, standIn: this.standIn() };
    await this.safe?.write(STORED_AS, me.device === null ? null : JSON.stringify(remembered));
  }

  private forgetUnlessTemporary(): void {
    if (!this.person()?.mustChangePassword) {
      this.temporaryPassword = null;
    }
  }
}
