import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { StaffRole } from '../../api/types';
import { STAFF_ROLES } from '../../session/roles';

@Component({
  selector: 'app-role-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  template: `
    <fieldset [disabled]="disabled()">
      <legend>Puesto</legend>
      @for (option of roles; track option.id) {
        <label class="option key">
          <input
            type="radio"
            name="role"
            [value]="option.id"
            [checked]="role() === option.id"
            (change)="role.set(option.id)"
          />
          <strong>{{ option.name }}</strong>
          {{ option.can }}
        </label>
      }
    </fieldset>
  `,
})
export class RolePicker {
  readonly role = model.required<StaffRole>();
  readonly disabled = input(false);
  protected readonly roles = STAFF_ROLES;
}
