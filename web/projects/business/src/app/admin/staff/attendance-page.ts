import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatDuration, Icon, Sheet } from 'shared';
import { AttendanceEntry, AttendanceWeek } from '../../api/types';
import { longDate } from '../../schedules/dates';
import { WeekNav } from '../../schedules/week-nav';
import { Session } from '../../session/session';
import { HeaderAction } from '../../ui/header-action';
import { PersonBadge } from '../../ui/person-badge';
import { AttendanceForm } from './attendance-form';
import { describeCorrection, describeEntry, entryTags } from './attendance-texts';

/** Las horas que trabajó cada quien en la semana. */
@Component({
  selector: 'app-attendance-page',
  imports: [AttendanceForm, HeaderAction, Icon, PersonBadge, RouterLink, Sheet, WeekNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './schedule.css'],
  template: `
    @if (attendance.error()) {
      <p>No pudimos cargar las asistencias.</p>
      <button type="button" class="button" (click)="attendance.reload()">Reintentar</button>
    } @else if (page(); as page) {
      <app-week-nav [week]="page.week" [today]="page.today" (chosen)="goTo($event)" />
      <ul class="week">
        @for (person of page.rows; track person.id) {
          <li class="person">
            <header>
              <app-person-badge [name]="person.name" [color]="person.color" [size]="48" />
              <h3>{{ person.name }}</h3>
              <div class="total">
                <strong>{{ person.worked }}</strong>
                @if (person.scheduled) {
                  <span class="soft">Turnos: {{ person.scheduled }}</span>
                }
              </div>
            </header>
            @if (person.rows.length > 0) {
              <ul class="entries">
                @for (row of person.rows; track row.entry.id) {
                  <li>
                    <button
                      type="button"
                      class="entry key"
                      [class.gone]="row.entry.state === 'removed'"
                      (click)="open.set({ name: person.name, entry: row.entry })"
                    >
                      <span class="when">
                        <strong>{{ row.day }}</strong>
                        {{ row.hours }}
                      </span>
                      @for (tag of row.tags; track tag.text) {
                        <span class="tag" [class.attention]="tag.attention">{{ tag.text }}</span>
                      }
                      <span class="length">{{ row.length }}</span>
                    </button>
                  </li>
                }
              </ul>
            }
          </li>
        }
      </ul>
      <p class="soft hint">
        Cada quien registra su hora con su PIN en “Entrada y salida”, desde cualquier tableta.
      </p>
      @if (canCorrect()) {
        <button
          *appHeaderAction
          type="button"
          class="button button-primary main-action"
          (click)="adding.set(true)"
        >
          <al-icon name="plus" [size]="22" />
          <span>Agregar <span class="phone-hidden">asistencia</span></span>
        </button>
      }

      @if (adding()) {
        <al-sheet heading="Agregar asistencia" (closed)="adding.set(false)">
          <app-attendance-form [today]="page.today" [people]="page.active" (saved)="refresh()" />
        </al-sheet>
      }
      @if (open(); as shown) {
        <al-sheet [heading]="shown.name" (closed)="open.set(null)">
          @if (canCorrect() && shown.entry.state !== 'removed') {
            <app-attendance-form
              class="stack"
              [today]="page.today"
              [people]="page.active"
              [entry]="shown.entry"
              (saved)="refresh()"
            />
          } @else {
            <p class="stack">
              {{ dayOf(shown.entry) }}<br />
              {{ describe(shown.entry) }}
            </p>
            @if (needsPassword() && shown.entry.state !== 'removed') {
              <a class="button" routerLink="/entrar" [queryParams]="{ para: router.url }">
                <al-icon name="key" [size]="22" /> Corregir con contraseña
              </a>
            }
          }
          @if (shown.entry.corrections.length > 0) {
            <section class="stack">
              <h3>Cambios</h3>
              <ul class="changes">
                @for (change of changesOf(shown.entry); track $index) {
                  <li>
                    <strong>{{ change.title }}</strong>
                    @if (change.before) {
                      <br />{{ change.before }}
                    }
                  </li>
                }
              </ul>
            </section>
          }
        </al-sheet>
      }
    } @else {
      <p role="status">Cargando…</p>
    }
  `,
})
export class AttendancePage {
  /** Viene en la dirección (?semana=2026-12-21), así Turnos abre en la misma. */
  readonly semana = input<string>();

  private readonly session = inject(Session);
  private readonly timezone = this.session.business()?.timezone ?? 'UTC';
  protected readonly router = inject(Router);
  protected readonly adding = signal(false);
  protected readonly open = signal<{ name: string; entry: AttendanceEntry } | null>(null);
  protected readonly attendance = httpResource<AttendanceWeek>(() => {
    const week = this.semana();
    return `/api/admin/attendance${week ? `?week=${encodeURIComponent(week)}` : ''}`;
  });

  /** Corregir es del dueño, y con su contraseña. */
  private readonly isOwner = computed(() => this.session.can('manage_business'));
  protected readonly canCorrect = computed(
    () => this.isOwner() && this.session.person()?.signedInWith === 'password',
  );
  protected readonly needsPassword = computed(() => this.isOwner() && !this.canCorrect());
  protected readonly page = computed(() => {
    if (!this.attendance.hasValue()) {
      return null;
    }

    const { week, today, people } = this.attendance.value();
    return {
      week,
      today,
      active: people.filter((person) => person.active),
      rows: people.map((person) => ({
        id: person.id,
        name: person.name,
        color: person.color,
        worked: person.workedMinutes > 0 ? formatDuration(person.workedMinutes) : 'Sin horas',
        scheduled: person.scheduledMinutes > 0 ? formatDuration(person.scheduledMinutes) : null,
        rows: person.entries.map((entry) => ({
          entry,
          day: this.dayOf(entry),
          hours: this.describe(entry),
          length: entry.minutes === null ? '' : formatDuration(entry.minutes),
          tags: entryTags(entry),
        })),
      })),
    };
  });

  protected goTo(week: string | null): void {
    void this.router.navigate([], { queryParams: { semana: week } });
  }

  protected refresh(): void {
    this.attendance.reload();
    this.adding.set(false);
    this.open.set(null);
  }

  protected dayOf(entry: AttendanceEntry): string {
    return longDate(entry.date);
  }

  protected describe(entry: AttendanceEntry): string {
    return describeEntry(entry, this.timezone);
  }

  protected changesOf(entry: AttendanceEntry) {
    return entry.corrections.map((correction) => describeCorrection(correction, this.timezone));
  }
}
