import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Icon } from 'shared';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { ProblemNote } from '../ui/problem-note';
import { shareText } from '../ui/share-text';
import { BusinessOwner } from './platform-types';

/** Enlace de un solo uso para que el dueño ponga una contraseña nueva. Nosotros nunca la vemos. */
@Component({
  selector: 'app-access-link',
  imports: [Icon, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin/admin-page.css',
  styles: `
    .address {
      padding: 14px;
      border-radius: var(--radius-m);
      background: var(--agua-suave);
      overflow-wrap: anywhere;
      user-select: all;
    }
  `,
  template: `
    <div class="stack">
      @if (address(); as address) {
        <p class="address">{{ address }}</p>
        <p>Sirve una vez y vence en una hora. No se vuelve a mostrar.</p>
        <div class="actions">
          <button type="button" class="button" (click)="done.emit()">Listo</button>
          <button type="button" class="button button-primary" (click)="share(address)">
            <al-icon name="share" [size]="22" /> Enviar
          </button>
        </div>
      } @else {
        <p>
          {{ owner().name }} pondrá una contraseña nueva. La actual sigue sirviendo hasta entonces.
        </p>
        <p>Antes confirma por teléfono que de verdad te lo pidió.</p>
        <app-problem-note [message]="action.problem()" />
        <button
          type="button"
          class="button button-primary"
          [disabled]="action.busy()"
          (click)="create()"
        >
          Crear enlace
        </button>
      }
    </div>
  `,
})
export class AccessLink {
  readonly businessId = input.required<string>();
  readonly owner = input.required<BusinessOwner>();
  readonly done = output();

  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly address = signal<string | null>(null);

  protected async create(): Promise<void> {
    await this.action.run(async () => {
      const { token } = await firstValueFrom(
        this.http.post<{ readonly token: string }>(
          `/api/platform/businesses/${this.businessId()}/owner-reset`,
          { username: this.owner().username },
        ),
      );
      // Después de #, que no viaja a ningún servidor.
      this.address.set(`${location.origin}/restablecer#${token}`);
    });
  }

  protected async share(address: string): Promise<void> {
    const result = await shareText('Tu acceso a Antojo Listo', address);
    if (result === 'copied') {
      this.notices.show('Copiado');
    } else if (result === 'failed') {
      this.notices.warn('No se copió. Tócalo para seleccionarlo y cópialo tú');
    }
  }
}
