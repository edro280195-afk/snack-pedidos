import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { APP_NAME, Icon } from 'shared';
import { HomeSteps } from '../notices/home-steps';
import { OrderLink } from '../order/order-api';
import { Install } from './install';

/** "Guarda Antojo Listo en tu celular": abre el pedido con un toque y enseña más tiendas. Es opcional. */
@Component({
  selector: 'app-install-card',
  imports: [HomeSteps, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Vacía no deja un hueco entre las demás tarjetas.
  host: { '[hidden]': '!offered() && !steps()' },
  styles: `
    section {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 4px 16px;
      align-items: center;
      padding: 20px;
      border-radius: var(--radius-l);
      background: var(--blanco);
    }

    img {
      grid-row: span 2;
      border-radius: 16px;
    }

    h2 {
      font-size: 22px;
      overflow-wrap: anywhere;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      grid-column: 1 / -1;
      gap: 12px;
      margin-top: 14px;
    }

    .button {
      flex: 1 1 130px;
    }
  `,
  template: `
    @if (offered()) {
      <section aria-labelledby="install">
        <img src="icono-192.png" alt="" width="64" height="64" />
        <h2 id="install">Guarda {{ appName }} en tu celular</h2>
        <p>Abre tus pedidos con un toque y encuentra más antojos.</p>
        <div class="actions">
          <button type="button" class="button" (click)="install.decline()">Ahora no</button>
          <button type="button" class="button button-strong" (click)="save()">
            <al-icon name="add-to-home" [size]="24" /> Guardar
          </button>
        </div>
      </section>
    }
    @if (steps()) {
      <app-home-steps purpose="keep" (closed)="steps.set(false)" />
    }
  `,
})
export class InstallCard {
  /** El pedido que se está viendo. Nulo en la portada. */
  readonly link = input.required<OrderLink | null>();

  protected readonly install = inject(Install);
  protected readonly appName = APP_NAME;
  protected readonly steps = signal(false);
  protected readonly offered = computed(
    () => !this.install.declined() && this.install.way() !== null,
  );

  protected async save(): Promise<void> {
    if (this.install.way() === 'ask') {
      await this.install.ask();
      return;
    }

    this.steps.set(true);
    const link = this.link();
    if (link !== null) {
      await this.install.prepareSteps(link);
    }
  }
}
