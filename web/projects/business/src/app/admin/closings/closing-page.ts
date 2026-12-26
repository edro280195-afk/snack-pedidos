import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  dayLabel,
  formatMoney,
  formatTime,
  Icon,
  subtractMoney,
  sumMoney,
  weekdayName,
} from 'shared';
import { readProblem } from '../../api/problem';
import { ClosingDetail, ClosingMoment, CollectedBy } from '../../api/types';
import { Session } from '../../session/session';
import { describeDifference, METHOD_NAMES } from './closing-texts';

/** Un corte completo: quién abrió, quién cobró cada peso, quién cerró y desde qué tableta. */
@Component({
  selector: 'app-closing-page',
  imports: [Icon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './closings.css'],
  templateUrl: './closing-page.html',
})
export class ClosingPage {
  readonly id = input.required<string>();

  private readonly timezone = inject(Session).business()?.timezone ?? 'UTC';
  protected readonly closing = httpResource<ClosingDetail>(
    () => `/api/admin/closings/${this.id()}`,
  );
  protected readonly problem = computed(() => {
    const error = this.closing.error();
    return error ? readProblem(error).message : null;
  });
  protected readonly day = computed(() => {
    const day = this.closing.hasValue() ? this.closing.value() : null;
    return (
      day && {
        ...day,
        month: day.labelDate.slice(0, 7),
        title: `${weekdayName(day.labelDate)} ${dayLabel(day)}`,
        total: sumMoney(...day.byPerson.map(total)),
        methods: (day.result?.methods ?? []).map((line) => ({
          ...line,
          name: METHOD_NAMES[line.method],
          difference: describeDifference(subtractMoney(line.counted, line.expected)),
        })),
        groups: [
          { name: 'Por persona', heading: 'Persona', lines: day.byPerson },
          { name: 'Por tableta', heading: 'Tableta', lines: day.byDevice },
        ],
        payments: day.payments.map((payment) => ({
          ...payment,
          order: `${String(payment.folio)} ${payment.customerName ?? ''}`.trim(),
          from: payment.orderDate && dayLabel({ labelDate: payment.orderDate, sequence: 1 }),
          method: METHOD_NAMES[payment.method],
        })),
        unconfirmed: [day.opened, day.closed, ...day.movements, ...day.payments].filter(
          (step) => step && !step.signedIn,
        ).length,
      }
    );
  });

  protected readonly money = formatMoney;
  protected readonly total = total;

  protected time(at: string): string {
    return formatTime(at, this.timezone);
  }

  protected where(moment: ClosingMoment): string {
    return `${this.time(moment.at)} · ${moment.device}`;
  }
}

const total = (line: CollectedBy): number => sumMoney(line.cash, line.card, line.transfer);
