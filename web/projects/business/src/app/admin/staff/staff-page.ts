import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Icon, Sheet } from 'shared';
import { StaffListItem } from '../../api/types';
import { staffRoleName } from '../../session/roles';
import { Session } from '../../session/session';
import { HeaderAction } from '../../ui/header-action';
import { PersonBadge } from '../../ui/person-badge';
import { StaffCreate } from './staff-create';
import { StaffEdit } from './staff-edit';

@Component({
  selector: 'app-staff-page',
  imports: [HeaderAction, Icon, PersonBadge, Sheet, StaffCreate, StaffEdit],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  template: `
    @if (staff.error()) {
      <p>No pudimos cargar tu personal.</p>
      <button type="button" class="button" (click)="staff.reload()">Reintentar</button>
    } @else {
      <ul class="list pairs" [attr.aria-busy]="staff.isLoading()">
        @for (person of staff.value(); track person.id) {
          <li>
            <button
              type="button"
              class="row key"
              [class.off]="!person.active"
              (click)="editing.set(person)"
            >
              <app-person-badge [name]="person.name" [color]="person.color" [size]="52" />
              <span class="main">
                <strong>{{ person.name }}{{ person.isMe ? ' (tú)' : '' }}</strong>
                <span class="soft">{{ roleName(person.role) }}</span>
              </span>
              <span class="tags">
                @if (!person.active) {
                  <span class="tag">Sin acceso</span>
                } @else {
                  @if (person.canRunSalesDay) {
                    <span class="tag">Abre y corta</span>
                  }
                  @if (person.hasTemporaryPassword) {
                    <span class="tag attention">Aún no entra</span>
                  }
                  @if (person.hasPin) {
                    <span class="tag">PIN</span>
                  }
                  @if (person.username) {
                    <span class="tag">Usuario</span>
                  }
                }
              </span>
            </button>
          </li>
        } @empty {
          <li>Cargando…</li>
        }
      </ul>
      @if (staff.value().length === 1) {
        <p class="soft hint">Aún trabajas sin equipo. Toca "Agregar persona".</p>
      }
    }

    <button
      *appHeaderAction
      type="button"
      class="button button-primary main-action"
      (click)="adding.set(true)"
    >
      <al-icon name="plus" [size]="22" />
      <span>Agregar <span class="phone-hidden">persona</span></span>
    </button>

    @if (adding()) {
      <al-sheet heading="Agregar persona" (closed)="close()">
        <app-staff-create
          [slug]="session.business()?.slug ?? ''"
          (saved)="refresh()"
          (finished)="close()"
        />
      </al-sheet>
    }
    @if (editing(); as person) {
      <al-sheet [heading]="person.name" (closed)="close()">
        <app-staff-edit
          [person]="person"
          [slug]="session.business()?.slug ?? ''"
          (saved)="refresh()"
          (finished)="close()"
        />
      </al-sheet>
    }
  `,
})
export class StaffPage {
  protected readonly session = inject(Session);
  protected readonly staff = httpResource<StaffListItem[]>(() => '/api/admin/staff', {
    defaultValue: [],
  });
  protected readonly adding = signal(false);
  protected readonly editing = signal<StaffListItem | null>(null);
  protected readonly roleName = staffRoleName;

  protected refresh(): void {
    this.staff.reload();

    // El primer PIN enciende el acceso con PIN del negocio.
    void this.session.refresh();
  }

  protected close(): void {
    this.adding.set(false);
    this.editing.set(null);
  }
}
