import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { describeClockRange, formatDuration, Icon, Sheet, weekdayName } from 'shared';
import { Shift, ShiftWeek, WeekCopied } from '../../api/types';
import { longDate, shortDate, weekDates, weekName } from '../../schedules/dates';
import { WeekNav } from '../../schedules/week-nav';
import { Action } from '../../ui/action';
import { HeaderAction } from '../../ui/header-action';
import { Notices } from '../../ui/notices';
import { PersonBadge } from '../../ui/person-badge';
import { ProblemNote } from '../../ui/problem-note';
import { shareText } from '../../ui/share-text';
import { ShiftForm } from './shift-form';

/** Quién trabaja cada día y a qué hora. */
@Component({
  selector: 'app-shifts-page',
  imports: [HeaderAction, Icon, PersonBadge, ProblemNote, Sheet, ShiftForm, WeekNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './schedule.css'],
  template: `
    @if (shifts.error()) {
      <p>No pudimos cargar los turnos.</p>
      <button type="button" class="button" (click)="shifts.reload()">Reintentar</button>
    } @else if (page(); as page) {
      <app-week-nav [week]="page.week" [today]="page.today" (chosen)="goTo($event)" />
      <app-problem-note [message]="action.problem()" />
      @if (page.isEmpty) {
        <p>Aún no hay turnos en esta semana.</p>
      }
      <div class="actions tools">
        @if (page.canCopy) {
          <button
            type="button"
            class="button"
            [disabled]="action.busy()"
            (click)="copyWeek(page.week)"
          >
            <al-icon name="copy" [size]="22" /> Copiar la semana anterior
          </button>
        }
        @if (!page.isEmpty) {
          <button type="button" class="button" (click)="share()">
            <al-icon name="share" [size]="22" /> Compartir
          </button>
        }
      </div>
      <ol class="week">
        @for (day of page.days; track day.date) {
          <li class="day" [class.today]="day.isToday">
            <h3>
              {{ day.name }}
              <small>{{ day.short }}{{ day.isToday ? ' · Hoy' : '' }}</small>
            </h3>
            <div class="blocks">
              @for (block of day.blocks; track block.shift.id) {
                <button type="button" class="block key" (click)="editing.set(block.shift)">
                  <app-person-badge [name]="block.name" [color]="block.color" [size]="40" />
                  <span>
                    <strong>{{ block.name }}</strong>
                    {{ block.hours }}
                  </span>
                </button>
              } @empty {
                <span class="soft">Nadie</span>
              }
            </div>
            <button
              type="button"
              class="button add"
              [attr.aria-label]="'Agregar turno: ' + day.label"
              (click)="adding.set({ day: day.date })"
            >
              <al-icon name="plus" [size]="22" />
            </button>
          </li>
        }
      </ol>
      @if (page.totals.length > 0) {
        <p class="hint">
          @for (person of page.totals; track person.id) {
            <span class="tag">{{ person.name }}: {{ person.hours }}</span
            >&ngsp;
          }
        </p>
      }
      <button
        *appHeaderAction
        type="button"
        class="button button-primary main-action"
        (click)="adding.set({ day: null })"
      >
        <al-icon name="plus" [size]="22" />
        <span>Agregar <span class="phone-hidden">turno</span></span>
      </button>

      @if (adding(); as asked) {
        <al-sheet heading="Agregar turno" (closed)="adding.set(null)">
          <app-shift-form
            [week]="page.week"
            [people]="page.active"
            [suggestion]="page.last"
            [day]="asked.day"
            (saved)="shifts.reload()"
            (finished)="adding.set(null)"
          />
        </al-sheet>
      }
      @if (editing(); as shift) {
        <al-sheet [heading]="'Turno de ' + nameOf(shift)" (closed)="editing.set(null)">
          <app-shift-form
            [week]="page.week"
            [people]="page.active"
            [shift]="shift"
            (saved)="shifts.reload()"
            (finished)="editing.set(null)"
          />
        </al-sheet>
      }
    } @else {
      <p role="status">Cargando…</p>
    }
  `,
})
export class ShiftsPage {
  /** Viene en la dirección (?semana=2026-12-21), así Asistencias abre en la misma. */
  readonly semana = input<string>();

  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();

  /** El día que se tocó, o ninguno si se abrió desde el encabezado. Nulo con la hoja cerrada. */
  protected readonly adding = signal<{ readonly day: string | null } | null>(null);
  protected readonly editing = signal<Shift | null>(null);
  protected readonly shifts = httpResource<ShiftWeek>(() => {
    const week = this.semana();
    return `/api/admin/shifts${week ? `?week=${encodeURIComponent(week)}` : ''}`;
  });
  private readonly people = computed(
    () =>
      new Map(
        (this.shifts.hasValue() ? this.shifts.value().people : []).map((person) => [
          person.id,
          person,
        ]),
      ),
  );
  protected readonly page = computed(() => {
    if (!this.shifts.hasValue()) {
      return null;
    }

    const { week, today, canCopy, people, shifts } = this.shifts.value();
    return {
      week,
      today,
      canCopy,
      isEmpty: shifts.length === 0,
      active: people.filter((person) => person.active),
      last: shifts.at(-1) ?? null,
      days: weekDates(week).map((date) => ({
        date,
        name: weekdayName(date),
        short: shortDate(date),
        label: longDate(date),
        isToday: date === today,
        blocks: shifts
          .filter((shift) => shift.date === date)
          .map((shift) => ({
            shift,
            name: this.nameOf(shift),
            color: this.people().get(shift.staffMemberId)?.color ?? null,
            hours: describeClockRange(shift.startsAt, shift.endsAt),
          })),
      })),
      totals: people.flatMap(({ id, name }) => {
        const minutes = shifts
          .filter((shift) => shift.staffMemberId === id)
          .reduce((total, shift) => total + shift.minutes, 0);
        return minutes > 0 ? [{ id, name, hours: formatDuration(minutes) }] : [];
      }),
    };
  });

  protected nameOf(shift: Shift): string {
    return this.people().get(shift.staffMemberId)?.name ?? '';
  }

  protected goTo(week: string | null): void {
    void this.router.navigate([], { queryParams: { semana: week } });
  }

  protected async copyWeek(week: string): Promise<void> {
    await this.action.run(async () => {
      const { copied, skipped } = await firstValueFrom(
        this.http.post<WeekCopied>('/api/admin/shifts/copy', { week }),
      );
      this.shifts.reload();
      const added = `${String(copied)} ${copied === 1 ? 'turno copiado' : 'turnos copiados'}`;
      if (skipped === 0) {
        this.notices.show(added);
      } else {
        this.notices.warn(`${added}. ${String(skipped)} no: ya había otro o ya no trabaja aquí`);
      }
    });
  }

  protected async share(): Promise<void> {
    const page = this.page();
    if (!page) {
      return;
    }

    const title = `Turnos del ${weekName(page.week)}`;
    const days = page.days
      .filter((day) => day.blocks.length > 0)
      .map((day) =>
        [longDate(day.date), ...day.blocks.map((block) => `- ${block.name}: ${block.hours}`)].join(
          '\n',
        ),
      );
    const result = await shareText(title, [title, ...days].join('\n\n'));
    if (result === 'copied') {
      this.notices.show('Turnos copiados');
    } else if (result === 'failed') {
      this.notices.warn('No se pudieron compartir los turnos');
    }
  }
}
