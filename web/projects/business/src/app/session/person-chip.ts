import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Notices } from '../ui/notices';
import { PersonBadge } from '../ui/person-badge';
import { Session } from './session';

/** Quién tiene la tableta. Tocarlo la deja lista para la siguiente persona. */
@Component({
  selector: 'app-person-chip',
  imports: [PersonBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    button {
      --face: var(--chip, var(--blanco));
      --edge: var(--chip-edge, var(--canto));

      display: flex;
      align-items: center;
      gap: 9px;
      min-height: 56px;
      padding: 0 14px 0 9px;
      border-radius: 17px;
      color: var(--chip-ink, var(--tinta));
      font-size: 16px;
      font-weight: 500;
      line-height: 1.12;
      text-align: left;
    }

    strong {
      display: block;
      max-width: 130px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 17px;
      font-weight: 800;
    }

    small {
      font-size: inherit;
      white-space: nowrap;
    }

    /* Donde falta espacio basta su inicial; el lector de pantalla sigue diciendo todo. */
    @media (max-width: 599px) {
      button {
        min-height: 50px;
        border-radius: 15px;
      }
    }

    @media (max-width: 899px) {
      button {
        padding: 0 7px;
      }

      strong,
      small {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
    }
  `,
  template: `
    @if (session.person(); as person) {
      <button type="button" class="key" (click)="changePerson()">
        <app-person-badge [name]="person.name" [color]="person.color" [size]="36" />
        <span>
          <strong>{{ person.name }}</strong>
          <small>Cambiar persona</small>
        </span>
      </button>
    }
  `,
})
export class PersonChip {
  protected readonly session = inject(Session);
  private readonly notices = inject(Notices);

  protected async changePerson(): Promise<void> {
    // El "Deshacer" de una persona no se queda para la siguiente.
    this.notices.hide();
    try {
      await this.session.signOut();
    } catch {
      this.notices.warn('Sin internet. Intenta de nuevo.');
    }
  }
}
