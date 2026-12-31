import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { formatDateTime } from 'shared';
import { BlockedCustomer } from '../../api/types';
import { Session } from '../../session/session';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';

/** A quién ya no se le reciben pedidos por la app. Si no hay nadie, no se ve. */
@Component({
  selector: 'app-blocked-list',
  imports: [ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    section {
      display: grid;
      gap: 12px;
      max-width: 680px;
      margin-top: 34px;
    }

    h2 {
      font-size: 26px;
    }

    ul {
      display: grid;
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 14px;
      padding: 12px 16px;
      border-radius: var(--radius-l);
      background: var(--blanco);
      box-shadow: inset 0 0 0 2px var(--linea);
    }

    span {
      flex: 1 1 200px;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    small {
      display: block;
      color: var(--gris);
      font-size: 16px;
    }
  `,
  template: `
    @if (rows().length > 0) {
      <section aria-labelledby="blocked-title">
        <h2 id="blocked-title">Clientes bloqueados</h2>
        <p class="soft">No pueden ordenar por la app. En tu mostrador los atiendes igual.</p>
        <ul>
          @for (row of rows(); track row.id) {
            <li>
              <span>
                <strong>{{ row.name }}</strong>
                <small>{{ row.detail }}</small>
              </span>
              <button
                type="button"
                class="button"
                [attr.aria-label]="'Volver a recibir pedidos de ' + row.name"
                [disabled]="action.busy()"
                (click)="unblock(row.id)"
              >
                Volver a recibir
              </button>
            </li>
          }
        </ul>
        <app-problem-note [message]="action.problem()" />
      </section>
    }
  `,
})
export class BlockedList {
  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  private readonly timezone = inject(Session).business()?.timezone ?? 'UTC';
  private readonly blocked = httpResource<readonly BlockedCustomer[]>(
    () => '/api/admin/storefront/blocked',
  );
  protected readonly action = new Action();

  protected readonly rows = computed(() =>
    (this.blocked.hasValue() ? this.blocked.value() : []).map(
      ({ id, name, blockedAt, blockedBy }) => ({
        id,
        name: name ?? 'Sin nombre',
        detail: [blockedBy, formatDateTime(blockedAt, this.timezone)].filter(Boolean).join(', '),
      }),
    ),
  );

  protected async unblock(id: string): Promise<void> {
    const unblocked = await this.action.run(async () => {
      await firstValueFrom(this.http.delete(`/api/admin/storefront/blocked/${id}`));
    });
    if (unblocked) {
      this.blocked.reload();
      this.notices.show('Ya puede ordenar otra vez');
    }
  }
}
