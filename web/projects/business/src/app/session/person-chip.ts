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
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 56px;
      padding: 0 16px;
      border-radius: var(--radius-m);
      background: var(--chip, rgb(255 255 255 / 44%));
      font-size: 16px;
      font-weight: 500;
      line-height: 1.2;
      text-align: left;
    }

    strong {
      display: block;
      max-width: 200px;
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

    @media (max-width: 599px) {
      button {
        padding: 0 12px;
      }

      strong {
        max-width: clamp(88px, 28vw, 160px);
      }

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
      <button type="button" (click)="changePerson()">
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
