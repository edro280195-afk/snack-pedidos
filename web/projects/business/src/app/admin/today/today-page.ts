import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { dayLabel, formatMoney, formatTime, Icon, weekdayName } from 'shared';
import { TodayDay, TodayView } from '../../api/types';
import { Session } from '../../session/session';
import { PageHeader } from '../../ui/page-header';
import { PersonBadge } from '../../ui/person-badge';
import { refreshWhileVisible } from '../../ui/refresh-while-visible';
import { totalOf } from '../closings/closing-texts';

const REFRESH_MS = 30_000;

/** Cómo va el día y qué necesita al dueño, de un vistazo. */
@Component({
  selector: 'app-today-page',
  imports: [Icon, PageHeader, PersonBadge, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './today.css'],
  templateUrl: './today-page.html',
})
export class TodayPage {
  private readonly session = inject(Session);
  private readonly timezone = this.session.business()?.timezone ?? 'UTC';
  protected readonly today = httpResource<TodayView>(() => '/api/admin/today');

  /** Si una actualización falla, lo último que se supo sigue en pantalla. */
  private readonly latest = linkedSignal<TodayView | null, TodayView | null>({
    source: () => (this.today.hasValue() ? this.today.value() : null),
    computation: (view, previous) => view ?? previous?.value ?? null,
  });
  protected readonly page = computed(() => {
    const view = this.latest();
    return (
      view && {
        day: view.day && this.describe(view.day),
        alerts: view.stockAlerts.map(({ id, name, level }) => ({
          id,
          name,
          level: level === 'out' ? 'Se acabó' : 'Queda poco',
        })),
        working: view.working.map((person) => ({
          ...person,
          since: `Desde las ${formatTime(person.since, this.timezone)}`,
        })),
      }
    );
  });
  protected readonly canCountSupplies = computed(() => this.session.can('manage_operation'));

  constructor() {
    refreshWhileVisible(() => this.today.reload(), REFRESH_MS);
  }

  private describe(day: TodayDay) {
    const name = `${weekdayName(day.labelDate)} ${dayLabel(day)}`;
    const time = (at: string): string => formatTime(at, this.timezone);
    return {
      id: day.id,
      isOpen: day.closedAt === null,
      title: day.closedAt === null ? 'Caja abierta' : 'Caja cerrada',
      detail:
        day.closedAt === null
          ? `${name}. Abrió ${day.openedBy}, ${time(day.openedAt)}`
          : `Último día: ${name}. Se cerró a las ${time(day.closedAt)}`,
      sales: formatMoney(day.sales),
      orders: day.orders,
      collected: formatMoney(totalOf(day.collected)),
      pending: day.pending > 0 ? formatMoney(day.pending) : null,
      preparing: day.preparing,
      ready: day.ready,
    };
  }
}
