import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Icon } from 'shared';
import { HomeSteps } from '../notices/home-steps';
import { OrderLink } from '../order/order-api';
import { Install } from './install';

/** "Guarda Elotes Luna en tu celular": queda como una app y abre el pedido con un toque. Es opcional. */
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
        <h2 id="install">Guarda {{ storeName() }} en tu celular</h2>
        <p>Queda como una app y abre tu pedido con un toque.</p>
        <div class="actions">
          <button type="button" class="button" (click)="decline()">Ahora no</button>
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
  readonly link = input.required<OrderLink>();
  readonly storeName = input.required<string>();

  private readonly install = inject(Install);
  private readonly declined = linkedSignal(() => this.install.isDeclined(this.link().business));
  protected readonly steps = signal(false);
  protected readonly offered = computed(() => !this.declined() && this.install.way() !== null);

  constructor() {
    effect(() => {
      this.install.prepare(this.link(), this.storeName());
    });
  }

  protected async save(): Promise<void> {
    if (this.install.way() === 'ask') {
      await this.install.ask();
      return;
    }

    this.steps.set(true);
    await this.install.prepareSteps(this.link(), this.storeName());
  }

  protected decline(): void {
    this.install.decline(this.link().business);
    this.declined.set(true);
  }
}
