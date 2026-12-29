import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { copyText, Icon } from 'shared';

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
      @if (result() === 'failed') {
        <p role="alert">No se copió. Tócala para seleccionarla y cópiala tú, o apúntala.</p>
      }
      <p>Pásasela ahora: no se vuelve a mostrar. Al entrar la va a cambiar.</p>
      <div class="actions">
        <button type="button" class="button" (click)="copy()">
          <al-icon [name]="result() === 'copied' ? 'check' : 'copy'" [size]="22" />
          {{ result() === 'copied' ? 'Copiada' : 'Copiar' }}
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

  /** Se dice aquí mismo: quien cree que ya la copió, pega otra. */
  protected readonly result = signal<'copied' | 'failed' | null>(null);

  protected async copy(): Promise<void> {
    this.result.set((await copyText(this.password())) ? 'copied' : 'failed');
  }
}
