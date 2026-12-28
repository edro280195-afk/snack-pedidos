import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { suggestUsername } from '../admin/suggest-username';
import { TemporaryPassword } from '../admin/temporary-password';
import { Action } from '../ui/action';
import { ProblemNote } from '../ui/problem-note';
import { suggestSlug, TIMEZONES } from './platform-texts';
import { BusinessCreated } from './platform-types';

/** Da de alta un negocio con su dueño. Empieza en práctica. */
@Component({
  selector: 'app-business-form',
  imports: [FormsModule, ProblemNote, TemporaryPassword],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin/admin-page.css',
  template: `
    @if (created(); as business) {
      @if (business.temporaryPassword; as password) {
        <app-temporary-password
          [username]="business.ownerUsername"
          [password]="password"
          (done)="finished.emit(business.id)"
        />
      } @else {
        <div class="stack">
          <p>
            <strong>{{ business.ownerUsername }}</strong> ya tenía usuario. Entra con su contraseña
            de siempre y elige este negocio.
          </p>
          <button type="button" class="button button-primary" (click)="finished.emit(business.id)">
            Ver negocio
          </button>
        </div>
      }
    } @else {
      <form (ngSubmit)="save()">
        <label class="field">
          Nombre del negocio
          <input
            class="input"
            name="name"
            autocomplete="off"
            maxlength="60"
            required
            [(ngModel)]="name"
          />
        </label>
        <label class="field">
          Nombre corto para enlaces
          <small>Minúsculas y guiones. Después no se cambia.</small>
          <input
            class="input"
            name="slug"
            autocomplete="off"
            autocapitalize="none"
            spellcheck="false"
            maxlength="40"
            required
            [(ngModel)]="slug"
          />
        </label>
        <label class="field">
          Zona horaria
          <select class="input" name="timezone" [(ngModel)]="timezone">
            @for (zone of timezones; track zone.id) {
              <option [value]="zone.id">{{ zone.name }}</option>
            }
          </select>
        </label>
        <label class="field">
          Nombre del dueño
          <input
            class="input"
            name="ownerName"
            autocomplete="off"
            maxlength="40"
            required
            [(ngModel)]="ownerName"
          />
        </label>
        <label class="field">
          Usuario del dueño
          <small>Si ya tiene otro negocio aquí, pon el mismo.</small>
          <input
            class="input"
            name="ownerUsername"
            autocomplete="off"
            autocapitalize="none"
            spellcheck="false"
            maxlength="60"
            required
            [(ngModel)]="ownerUsername"
          />
        </label>
        <label class="check key">
          <input type="checkbox" name="useTemplate" [(ngModel)]="useTemplate" />
          Con el menú de ejemplo
        </label>
        <app-problem-note [message]="action.problem()" />
        <div class="sheet-foot">
          <button
            type="submit"
            class="button button-primary"
            [disabled]="action.busy() || !name() || !slug() || !ownerName() || !ownerUsername()"
          >
            Dar de alta
          </button>
        </div>
      </form>
    }
  `,
})
export class BusinessForm {
  /** El negocio nuevo, cuando ya se anotó la contraseña de su dueño. */
  readonly finished = output<string>();

  private readonly http = inject(HttpClient);
  protected readonly action = new Action();
  protected readonly timezones = TIMEZONES;
  protected readonly name = signal('');
  protected readonly slug = linkedSignal(() => suggestSlug(this.name()));
  protected readonly timezone = signal<string>(TIMEZONES[0].id);
  protected readonly ownerName = signal('');
  protected readonly ownerUsername = linkedSignal(() =>
    suggestUsername(this.ownerName(), this.slug()),
  );
  protected readonly useTemplate = signal(false);
  protected readonly created = signal<BusinessCreated | null>(null);

  protected async save(): Promise<void> {
    await this.action.run(async () => {
      this.created.set(
        await firstValueFrom(
          this.http.post<BusinessCreated>('/api/platform/businesses', {
            name: this.name(),
            slug: this.slug(),
            timezone: this.timezone(),
            ownerName: this.ownerName(),
            ownerUsername: this.ownerUsername(),
            useTemplate: this.useTemplate(),
          }),
        ),
      );
    });
  }
}
