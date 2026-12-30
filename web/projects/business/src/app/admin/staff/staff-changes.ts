import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { formatDateTime } from 'shared';
import { StaffChange, StaffListItem } from '../../api/types';
import { staffRoleName } from '../../session/roles';
import { Session } from '../../session/session';

/** Quién le dio o le quitó permisos a una persona, de lo más nuevo a lo más viejo. */
@Component({
  selector: 'app-staff-changes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    ol {
      margin: 0 0 16px;
      padding: 0;
      list-style: none;
    }

    li {
      padding: 12px 0;
      border-top: 2px solid var(--agua-suave);
      line-height: 1.3;
      overflow-wrap: anywhere;
    }

    small {
      display: block;
      color: var(--gris);
      font-size: 16px;
    }
  `,
  template: `
    @if (changes.hasValue()) {
      <ol>
        @for (change of changes.value(); track change.id) {
          <li>
            <strong>{{ textOf(change) }}</strong>
            <small>{{ change.by }} · {{ time(change.at) }}</small>
          </li>
        } @empty {
          <li>Nadie ha cambiado sus permisos.</li>
        }
      </ol>
    } @else if (changes.error()) {
      <p role="alert">No pudimos cargar los cambios.</p>
      <button type="button" class="button" (click)="changes.reload()">Reintentar</button>
    } @else {
      <p role="status">Cargando…</p>
    }
  `,
})
export class StaffChanges {
  readonly person = input.required<StaffListItem>();

  private readonly timezone = inject(Session).business()?.timezone ?? 'UTC';
  protected readonly changes = httpResource<readonly StaffChange[]>(
    () => `/api/admin/staff/${this.person().id}/changes`,
  );

  protected time(at: string): string {
    return formatDateTime(at, this.timezone);
  }

  protected textOf({ kind, oldRole, newRole }: StaffChange): string {
    const role = newRole === null ? '' : staffRoleName(newRole);
    switch (kind) {
      case 'added':
        return `Se agregó como ${role}`;
      case 'role':
        return `De ${oldRole === null ? '' : staffRoleName(oldRole)} a ${role}`;
      case 'sales_day_on':
        return 'Ya puede abrir caja y hacer el corte';
      case 'sales_day_off':
        return 'Ya no puede abrir caja ni hacer el corte';
      case 'access_on':
        return 'Puede entrar a la app otra vez';
      case 'access_off':
        return 'Ya no puede entrar a la app';
    }
  }
}
