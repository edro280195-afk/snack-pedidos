import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Brand } from 'shared';
import { readProblem } from '../api/problem';
import { PairingStarted } from '../api/types';
import { Session } from '../session/session';
import { Television } from './television';

const CHECK_EVERY_MS = 3000;

/** La tele muestra un código y espera a que el dueño lo apruebe. Aquí no se escribe nada. */
@Component({
  selector: 'app-tv-pairing',
  imports: [RouterLink, Brand],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './tv-pairing.css',
  template: `
    <al-brand />
    <p>En tu celular entra a Administrar → Pantallas y toca <strong>Agregar tele</strong>.</p>
    <div class="code" role="status" [attr.aria-label]="'Código ' + spelled()">
      {{ shown() }}
    </div>
    <p>
      {{
        offline() ? 'Sin internet. Seguimos intentando.' : 'Escribe este código. Se renueva solo.'
      }}
    </p>
    @if (!television) {
      <a routerLink="/entrar" class="button">No es una tele</a>
    } @else if (television.opensAlone()) {
      <p>Se abrirá sola al encender la tele.</p>
    } @else {
      <button type="button" class="button" (click)="television.askToOpenAlone()">
        Que se abra sola al encender
      </button>
    }
  `,
})
export class TvPairing {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  protected readonly television = inject(Television, { optional: true });
  protected readonly offline = signal(false);
  private readonly pairing = signal<PairingStarted | null>(null);
  protected readonly spelled = computed(
    () => this.pairing()?.code.split('').join(' ') ?? 'cargando',
  );
  protected readonly shown = computed(() => {
    const code = this.pairing()?.code;
    return code ? `${code.slice(0, 3)} ${code.slice(3)}` : '··· ···';
  });

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isOpen = true;
    const check = async (): Promise<void> => {
      await this.check();
      if (isOpen && !this.session.device()) {
        timer = setTimeout(() => void check(), CHECK_EVERY_MS);
      }
    };
    void check();
    inject(DestroyRef).onDestroy(() => {
      isOpen = false;
      clearTimeout(timer);
    });
  }

  private async check(): Promise<void> {
    if (this.session.device()) {
      return;
    }

    try {
      const pairing = this.pairing();
      if (!pairing) {
        this.pairing.set(
          await firstValueFrom(this.http.post<PairingStarted>('/api/device/pairing', null)),
        );
      } else {
        const { linked } = await firstValueFrom(
          this.http.post<{ linked: boolean }>(`/api/device/pairing/${pairing.id}/claim`, {
            secret: pairing.secret,
          }),
        );
        if (linked) {
          await this.session.refresh();
        }
      }
      this.offline.set(false);
    } catch (error: unknown) {
      const { code } = readProblem(error);
      this.offline.set(code === 'offline');
      if (code === 'not_found') {
        this.pairing.set(null);
      }
    }
  }
}
