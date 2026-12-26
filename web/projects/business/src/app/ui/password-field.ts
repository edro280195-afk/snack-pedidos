import { ChangeDetectionStrategy, Component, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Icon } from 'shared';

let lastId = 0;

/** Contraseña que se puede mostrar mientras se escribe. */
@Component({
  selector: 'app-password-field',
  imports: [FormsModule, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .box {
      position: relative;
    }

    input {
      padding-right: 132px;
    }

    button {
      position: absolute;
      inset: 4px 4px 4px auto;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 14px;
      border-radius: 10px;
      background: transparent;
      font-weight: 700;
    }
  `,
  template: `
    <label class="field" [for]="id">
      {{ label() }}
      @if (hint()) {
        <small [id]="id + '-hint'">{{ hint() }}</small>
      }
    </label>
    <div class="box">
      <input
        class="input"
        required
        [id]="id"
        [name]="id"
        [type]="visible() ? 'text' : 'password'"
        [autocomplete]="autocomplete()"
        [attr.aria-describedby]="hint() ? id + '-hint' : null"
        [(ngModel)]="value"
        [ngModelOptions]="{ standalone: true }"
        maxlength="128"
        autocapitalize="none"
        spellcheck="false"
      />
      <button type="button" [attr.aria-pressed]="visible()" (click)="visible.set(!visible())">
        <al-icon [name]="visible() ? 'eye-off' : 'eye'" [size]="20" />
        {{ visible() ? 'Ocultar' : 'Mostrar' }}
      </button>
    </div>
  `,
})
export class PasswordField {
  readonly label = input.required<string>();
  readonly autocomplete = input.required<'current-password' | 'new-password'>();
  readonly hint = input('');
  readonly value = model('');

  protected readonly id = `password-${String(++lastId)}`;
  protected readonly visible = signal(false);
}
