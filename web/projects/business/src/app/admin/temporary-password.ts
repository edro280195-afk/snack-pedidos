import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Icon } from 'shared';
import { Notices } from '../ui/notices';

@Component({
  selector: 'app-temporary-password',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './admin-page.css',
  template: `
    <div class="stack">
      @if (username()) {
        <p>
          Usuario: <strong>{{ username() }}</strong>
        </p>
      }
      <p class="password">{{ password() }}</p>
      <p>Pásasela ahora: no se vuelve a mostrar. Al entrar la va a cambiar.</p>
      <div class="actions">
        <button type="button" class="button" (click)="copy()">
          <al-icon name="copy" [size]="22" /> Copiar
        </button>
        <button type="button" class="button button-primary" (click)="done.emit()">
          Ya la tengo
        </button>
      </div>
    </div>
  `,
})
export class TemporaryPassword {
  readonly password = input.required<string>();
  readonly username = input<string | null>(null);
  readonly done = output();

  private readonly notices = inject(Notices);

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.password());
      this.notices.show('Copiada');
    } catch {
      this.notices.show('Cópiala a mano: tócala para seleccionarla');
    }
  }
}
