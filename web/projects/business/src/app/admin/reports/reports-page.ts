import { httpResource } from '@angular/common/http';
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
import { Router, RouterLink } from '@angular/router';
import { Icon, localDate } from 'shared';
import { DayRange, ReportView } from '../../api/types';
import { SafeStore } from '../../session/safe-store';
import { Session } from '../../session/session';
import { Action } from '../../ui/action';
import { PageHeader } from '../../ui/page-header';
import { Pager } from '../../ui/pager';
import { ProblemNote } from '../../ui/problem-note';
import { BarTable } from './bar-table';
import { moveDate, Period, periodName, PERIODS, rangeOf, readDate, readPeriod } from './periods';
import { REPORT_FILES, ReportDownloads, ReportFile } from './report-files';
import { count, describeReport, topOf } from './report-texts';

/** Lo que no cambia al pasar de un periodo a otro. */
type Known = Pick<ReportView, 'latest' | 'first' | 'trial'>;

/** Ventas, cortes y tiempos de un día, una semana, un mes o toda la prueba. */
@Component({
  selector: 'app-reports-page',
  imports: [BarTable, Icon, PageHeader, Pager, ProblemNote, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', '../tabs.css', './reports.css'],
  templateUrl: './reports-page.html',
})
export class ReportsPage {
  /** Vienen en la dirección (?periodo=semana&fecha=2026-12-26), así regresar de un corte deja en lo mismo. */
  readonly periodo = input<string>();
  readonly fecha = input<string>();

  private readonly router = inject(Router);
  private readonly downloads = inject(ReportDownloads);
  private readonly session = inject(Session);
  private readonly today = localDate(
    new Date().toISOString(),
    this.session.business()?.timezone ?? 'UTC',
  );
  protected readonly action = new Action();
  protected readonly files = REPORT_FILES;
  /** La app instalada no tiene dónde guardar un archivo que luego se pueda abrir. */
  protected readonly canDownload = inject(SafeStore, { optional: true }) === null;
  protected readonly isOwner = computed(() => this.session.can('manage_business'));
  protected readonly showingAll = signal(false);

  private readonly known = signal<Known | null>(null);
  protected readonly period = computed(() => readPeriod(this.periodo()));
  private readonly date = computed(
    () => readDate(this.fecha()) ?? this.known()?.latest ?? this.today,
  );
  private readonly range = computed((): DayRange | null =>
    this.known() === null && readDate(this.fecha()) === null
      ? null
      : rangeOf(this.period(), this.date(), this.known()?.trial ?? null),
  );
  private readonly url = computed(() => {
    // Sin fecha, la API contesta con el último día que se vendió.
    const isLatest = this.period() === 'dia' && readDate(this.fecha()) === null;
    const range = isLatest ? null : this.range();
    return `/api/admin/reports/summary${range ? `?from=${range.from}&to=${range.to}` : ''}`;
  });
  protected readonly report = httpResource<ReportView>(() => this.url());

  /** Mientras llega otro periodo se queda el anterior, atenuado, para que la página no brinque. */
  private readonly shown = linkedSignal<ReportView | null, ReportView | null>({
    source: () => (this.report.hasValue() ? this.report.value() : null),
    computation: (view, previous) => view ?? previous?.value ?? null,
  });
  protected readonly tabs = computed(() =>
    (Object.keys(PERIODS) as Period[])
      .filter((period) => period !== 'prueba' || Boolean(this.known()?.trial))
      .map((period) => ({ period, name: PERIODS[period] })),
  );
  protected readonly heading = computed(() => {
    const range = this.range();
    const known = this.known();
    return (
      range &&
      known && {
        name: periodName(this.period(), range),
        moves: this.period() !== 'prueba',
        hasPrevious: known.first !== null && known.first < range.from,
        hasNext: range.to < known.latest,
      }
    );
  });
  protected readonly page = computed(() => {
    const view = this.shown();
    return (
      view && {
        ...describeReport(view.report),
        range: { from: view.from, to: view.to },
        isPractice: view.isPractice,
        hasAny: view.first !== null,
        notices:
          view.noticesSent + view.noticesFailed === 0
            ? null
            : {
                sent: count(view.noticesSent, 'aviso llegó', 'avisos llegaron'),
                failed:
                  view.noticesFailed === 0
                    ? null
                    : count(view.noticesFailed, 'no llegó', 'no llegaron'),
              },
      }
    );
  });

  protected readonly topOf = topOf;

  constructor() {
    effect(() => {
      const view = this.shown();
      if (view !== null) {
        this.known.set({ latest: view.latest, first: view.first, trial: view.trial });
      }
    });
  }

  protected show(period: Period): void {
    this.goTo(period, this.date());
  }

  protected move(steps: 1 | -1): void {
    this.goTo(this.period(), moveDate(this.period(), this.date(), steps));
  }

  protected async download(file: ReportFile, range: DayRange): Promise<void> {
    await this.action.run(() => this.downloads.save(file, range));
  }

  private goTo(period: Period, date: string): void {
    this.showingAll.set(false);
    void this.router.navigate([], { queryParams: { periodo: period, fecha: date } });
  }
}
