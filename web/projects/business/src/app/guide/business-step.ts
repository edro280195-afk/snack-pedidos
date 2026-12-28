import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { BusinessSettings, SettingsView } from '../api/types';
import { HoursPage } from '../admin/hours/hours-page';
import { LogoField } from '../admin/settings/logo-field';
import { Session } from '../session/session';
import { Action } from '../ui/action';
import { ProblemNote } from '../ui/problem-note';

/** Nombre, logo y horario. Cada cosa se guarda al ponerla: aquí no hay que buscar "Guardar". */
@Component({
  selector: 'app-business-step',
  imports: [FormsModule, HoursPage, LogoField, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .stack {
      display: grid;
      gap: 22px;
      margin-bottom: 36px;
    }

    h2 {
      margin-bottom: 14px;
      font-size: 28px;
    }
  `,
  template: `
    @if (settings.error()) {
      <p>No pudimos cargar tu negocio.</p>
      <button type="button" class="button" (click)="settings.reload()">Reintentar</button>
    } @else if (draft(); as current) {
      <div class="stack">
        <label class="field">
          Nombre del negocio
          <input
            class="input"
            name="name"
            autocomplete="off"
            maxlength="60"
            [ngModel]="current.name"
            [ngModelOptions]="{ updateOn: 'blur' }"
            (ngModelChange)="save({ name: $event })"
          />
        </label>
        <app-logo-field
          [photosUrl]="photosUrl()"
          [logoId]="current.logoId"
          (logoIdChange)="save({ logoId: $event })"
        />
        <app-problem-note [message]="action.problem()" />
      </div>
      <h2>¿A qué hora abres?</h2>
      <app-hours-page [guided]="true" />
    } @else {
      <p role="status">Cargando…</p>
    }
  `,
})
export class BusinessStep {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  protected readonly settings = httpResource<SettingsView>(() => '/api/admin/settings');
  protected readonly action = new Action();
  protected readonly draft = linkedSignal(() =>
    this.settings.hasValue() ? this.settings.value().settings : null,
  );
  protected readonly photosUrl = computed(() =>
    this.settings.hasValue() ? this.settings.value().photosUrl : '',
  );
  /** Uno tras otro: el logo puede terminar de subir mientras todavía se guarda el nombre. */
  private saving = Promise.resolve(true);

  protected save(part: Partial<BusinessSettings>): void {
    this.draft.update((draft) => (draft ? { ...draft, ...part } : draft));
    this.saving = this.saving.then(() =>
      this.action.run(async () => {
        await firstValueFrom(this.http.put('/api/admin/settings', this.draft()));
        await this.session.refresh();
      }),
    );
  }
}
