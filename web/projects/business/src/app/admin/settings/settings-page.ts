import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { BusinessSettings } from '../../api/types';
import { Session } from '../../session/session';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';

@Component({
  selector: 'app-settings-page',
  imports: [FormsModule, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  template: `
    <header><h1>Ajustes</h1></header>

    @if (settings.error()) {
      <p>No pudimos cargar tus ajustes.</p>
      <button type="button" class="button" (click)="settings.reload()">Reintentar</button>
    } @else if (draft(); as current) {
      <form (ngSubmit)="save(current)">
        <label class="field">
          Nombre del negocio
          <input
            class="input"
            name="name"
            autocomplete="off"
            maxlength="60"
            required
            [ngModel]="current.name"
            (ngModelChange)="change({ name: $event })"
          />
        </label>
        <label class="check">
          <input
            type="checkbox"
            name="pinEnabled"
            [ngModel]="current.pinEnabled"
            (ngModelChange)="change({ pinEnabled: $event })"
          />
          Entrar con PIN en las tabletas
        </label>
        <label class="check">
          <input
            type="checkbox"
            name="cashierCanRefund"
            [ngModel]="current.cashierCanRefund"
            (ngModelChange)="change({ cashierCanRefund: $event })"
          />
          Caja puede devolver dinero
        </label>
        <label class="check">
          <input
            type="checkbox"
            name="cashierSeesDifference"
            [ngModel]="current.cashierSeesDifference"
            (ngModelChange)="change({ cashierSeesDifference: $event })"
          />
          Caja ve si el corte cuadra
        </label>
        <label class="check">
          <input
            type="checkbox"
            name="allowCustomerAddons"
            [ngModel]="current.allowCustomerAddons"
            (ngModelChange)="change({ allowCustomerAddons: $event })"
          />
          Clientes pueden pedir más desde su celular
        </label>
        <app-problem-note [message]="action.problem()" />
        <button
          type="submit"
          class="button button-primary main-action"
          [disabled]="action.busy() || !hasChanges() || current.name.trim().length < 2"
        >
          Guardar
        </button>
      </form>
    } @else {
      <p role="status">Cargando…</p>
    }
  `,
})
export class SettingsPage {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly notices = inject(Notices);
  protected readonly settings = httpResource<BusinessSettings>(() => '/api/admin/settings');
  private readonly saved = computed(() =>
    this.settings.hasValue() ? this.settings.value() : null,
  );
  protected readonly draft = linkedSignal(() => this.saved());
  protected readonly action = new Action();
  protected readonly hasChanges = computed(
    () => JSON.stringify(this.draft()) !== JSON.stringify(this.saved()),
  );

  protected change(part: Partial<BusinessSettings>): void {
    this.draft.update((draft) => (draft ? { ...draft, ...part } : draft));
  }

  protected async save(settings: BusinessSettings): Promise<void> {
    await this.action.run(async () => {
      await firstValueFrom(this.http.put('/api/admin/settings', settings));
      this.settings.set({ ...settings, name: settings.name.trim() });
      await this.session.refresh();
      this.notices.show('Guardado');
    });
  }
}
