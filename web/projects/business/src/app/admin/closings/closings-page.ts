import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { dayLabel, formatMoney, formatTime, monthName, weekdayName } from 'shared';
import { ClosingMonth, ClosingSummary } from '../../api/types';
import { Session } from '../../session/session';
import { PageHeader } from '../../ui/page-header';
import { Pager } from '../../ui/pager';
import { describeDifference } from './closing-texts';

/** Los cortes de cada mes, del más nuevo al más viejo. Siempre están: no se pueden borrar. */
@Component({
  selector: 'app-closings-page',
  imports: [PageHeader, Pager, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './closings.css'],
  templateUrl: './closings-page.html',
})
export class ClosingsPage {
  /** Viene en la dirección (?mes=2026-12), así regresar de un corte deja en el mismo mes. */
  readonly mes = input<string>();

  private readonly router = inject(Router);
  private readonly timezone = inject(Session).business()?.timezone ?? 'UTC';
  protected readonly closings = httpResource<ClosingMonth>(() => {
    const month = this.mes();
    return `/api/admin/closings${month ? `?month=${encodeURIComponent(month)}` : ''}`;
  });
  protected readonly page = computed(() => {
    const month = this.closings.hasValue() ? this.closings.value() : null;
    return (
      month && {
        ...month,
        name: month.month ? monthName(month.month) : null,
        open: month.open && this.describe(month.open),
        rows: month.closings.map((closing) => this.describe(closing)),
      }
    );
  });

  protected readonly monthName = monthName;

  protected goTo(month: string | null): void {
    void this.router.navigate([], { queryParams: { mes: month } });
  }

  private describe(closing: ClosingSummary) {
    const time = (at: string): string => formatTime(at, this.timezone);
    return {
      id: closing.id,
      day: `${weekdayName(closing.labelDate)} ${dayLabel(closing)}`,
      isPractice: closing.isPractice,
      opened: `Abrió ${closing.openedBy}, ${time(closing.openedAt)}`,
      closed: closing.closedAt
        ? `Cerró ${closing.closedBy ?? ''}, ${time(closing.closedAt)}`
        : null,
      collected: formatMoney(closing.collected),
      difference: closing.difference === null ? null : describeDifference(closing.difference),
    };
  }
}
