import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { describeOpenings, Icon, Sheet, WEEK } from 'shared';
import { OpeningHours, SpecialDay } from '../../api/types';
import { longDate } from '../../schedules/dates';
import { PageHeader } from '../../ui/page-header';
import { describeSpecialDay, rangesOf } from './hours-texts';
import { SpecialDayForm } from './special-day-form';
import { WeekdayForm } from './weekday-form';

/** A qué hora abre la tienda. Es lo que ve el cliente: no abre ni cierra la caja. */
@Component({
  selector: 'app-hours-page',
  imports: [Icon, PageHeader, Sheet, SpecialDayForm, WeekdayForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  styles: `
    .intro {
      margin-bottom: 18px;
    }

    .title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 14px;
    }

    .row {
      min-height: 68px;
    }

    .row strong {
      flex: 0 0 120px;
    }

    .row .main {
      flex: 1 1 200px;
    }

    section {
      margin-top: 36px;
    }

    h2 {
      font-size: 28px;
    }

    .special .row strong {
      flex-basis: 180px;
    }

    @media (max-width: 599px) {
      .row {
        gap: 0 16px;
      }

      .row strong,
      .special .row strong {
        flex: 1 1 100%;
      }
    }
  `,
  template: `
    @if (!guided()) {
      <app-page-header heading="Horario" />
      <p class="intro">Tus clientes lo ven en su pedido. No abre ni cierra tu caja.</p>
    }
    @if (hours.error()) {
      <p>No pudimos cargar tu horario.</p>
      <button type="button" class="button" (click)="hours.reload()">Reintentar</button>
    } @else if (page(); as page) {
      <ul class="list">
        @for (day of page.week; track day.number) {
          <li>
            <button type="button" class="row key" (click)="weekday.set(day)">
              <strong>{{ day.name }}</strong>
              <span class="main" [class.soft]="day.isClosed">{{ day.hours }}</span>
              <al-icon name="edit" [size]="22" />
            </button>
          </li>
        }
      </ul>
      <section class="special">
        <div class="title">
          <h2>Días especiales</h2>
          <button type="button" class="button" (click)="special.set({ day: null })">
            <al-icon name="plus" [size]="22" />
            <span>Agregar <span class="phone-hidden">día especial</span></span>
          </button>
        </div>
        <ul class="list">
          @for (row of page.specialDays; track row.day.date) {
            <li>
              <button type="button" class="row key" (click)="special.set({ day: row.day })">
                <strong>{{ row.name }}</strong>
                <span class="main">{{ row.hours }}</span>
                <al-icon name="edit" [size]="22" />
              </button>
            </li>
          } @empty {
            <li>Un festivo, un evento o tus vacaciones: ponlos aquí para avisar.</li>
          }
        </ul>
      </section>

      @if (weekday(); as day) {
        <al-sheet [heading]="day.name" (closed)="weekday.set(null)">
          <app-weekday-form [week]="page.hours" [weekday]="day.number" (saved)="refresh()" />
        </al-sheet>
      }
      @if (special(); as shown) {
        <al-sheet
          [heading]="shown.day ? nameOf(shown.day) : 'Agregar día especial'"
          (closed)="special.set(null)"
        >
          <app-special-day-form [today]="page.today" [day]="shown.day" (saved)="refresh()" />
        </al-sheet>
      }
    } @else {
      <p role="status">Cargando…</p>
    }
  `,
})
export class HoursPage {
  /** Dentro del arranque guiado, que ya trae su título. */
  readonly guided = input(false);

  protected readonly weekday = signal<{ readonly number: number; readonly name: string } | null>(
    null,
  );
  protected readonly special = signal<{ readonly day: SpecialDay | null } | null>(null);
  protected readonly hours = httpResource<OpeningHours>(() => '/api/admin/hours');
  protected readonly page = computed(() => {
    if (!this.hours.hasValue()) {
      return null;
    }

    const { today, week, specialDays } = this.hours.value();
    return {
      today,
      hours: week,
      week: WEEK.map(({ number, name }) => {
        const ranges = rangesOf(week, number);
        return { number, name, hours: describeOpenings(ranges), isClosed: ranges.length === 0 };
      }),
      specialDays: specialDays.map((day) => ({
        day,
        name: this.nameOf(day),
        hours: describeSpecialDay(day),
      })),
    };
  });

  protected nameOf(day: SpecialDay): string {
    return longDate(day.date);
  }

  protected refresh(): void {
    this.hours.reload();
    this.weekday.set(null);
    this.special.set(null);
  }
}
