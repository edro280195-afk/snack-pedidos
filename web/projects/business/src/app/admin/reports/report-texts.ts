import {
  dayLabel,
  formatClock,
  formatDuration,
  formatMoney,
  subtractMoney,
  weekdayName,
} from 'shared';
import { Report, ReportCancel, ReportDay, ReportHour, ReportSupply } from '../../api/types';
import { formatEstimate } from '../../supplies/quantity';
import { describeDifference, METHOD_NAMES, totalOf } from '../closings/closing-texts';
import { BarRow } from './bar-table';

const TOP_PRODUCTS = 5;

export const count = (quantity: number, one: string, many: string): string =>
  `${String(quantity)} ${quantity === 1 ? one : many}`;

/** "7 p.m." */
export const hourName = (hour: number): string =>
  formatClock(`${String(hour).padStart(2, '0')}:00`).replace(':00', '');

/**
 * Las horas como pasaron, con las vacías de en medio. Quien vende de 6 p.m. a 1 a.m. lee la noche de corrido: se empieza
 * después del hueco más largo sin pedidos.
 */
export function inOrder(hours: readonly ReportHour[]): readonly ReportHour[] {
  if (hours.length === 0) {
    return [];
  }

  const orders = new Map(hours.map(({ hour, orders }) => [hour, orders]));
  const sold = [...orders.keys()].sort((a, b) => a - b);
  const gaps = sold.map((hour, index) => {
    const previous = sold[(index + sold.length - 1) % sold.length];
    return { hour, gap: (hour - previous + 24) % 24 || 24 };
  });
  const { hour: first, gap } = gaps.reduce((longest, next) =>
    next.gap > longest.gap ? next : longest,
  );
  return Array.from({ length: 25 - gap }, (_, index) => {
    const hour = (first + index) % 24;
    return { hour, orders: orders.get(hour) ?? 0 };
  });
}

/** Lo que enseña la pantalla, ya en palabras. */
export function describeReport(report: Report) {
  const hours = inOrder(report.hours);
  const busiest = hours.reduce<ReportHour | null>(
    (top, hour) => (top === null || hour.orders > top.orders ? hour : top),
    null,
  );
  return {
    isEmpty: report.days.length === 0,
    sales: formatMoney(report.sales),
    orders: report.orders,
    wait:
      report.typicalWaitMinutes === null
        ? null
        : formatDuration(Math.max(1, Math.round(report.typicalWaitMinutes))),
    added: report.addedItems > 0 ? formatMoney(report.addedSales) : null,
    collected: formatMoney(totalOf(report.collected)),
    methods: (['cash', 'card', 'transfer'] as const).map((method) => ({
      name: METHOD_NAMES[method],
      amount: formatMoney(report.collected[method]),
    })),
    busiest: busiest && `Más pedidos a las ${hourName(busiest.hour)}`,
    hours: hours.map(({ hour, orders }): BarRow => ({
      id: String(hour),
      name: hourName(hour),
      size: orders,
      amount: String(orders),
    })),
    products: report.products.map(({ productId, name, units, sales }): BarRow => ({
      id: productId,
      name,
      size: units,
      amount: String(units),
      detail: formatMoney(sales),
    })),
    days: report.days.map(describeDay),
    movements: report.movements.map(({ kind, reason, times, amount }) => ({
      reason,
      detail: `${kind === 'in' ? 'Entró' : 'Salió'} · ${count(times, 'vez', 'veces')}`,
      amount: formatMoney(kind === 'in' ? amount : -amount),
    })),
    cancels: [
      { title: 'Por motivo', unknown: 'Sin motivo', rows: report.cancelsByReason },
      { title: 'Por persona', unknown: 'Sin nombre', rows: report.cancelsByPerson },
    ].map(({ title, unknown, rows }) => ({
      title,
      rows: rows.map((row) => ({ name: row.name ?? unknown, ...describeCancel(row) })),
    })),
    supplies: report.supplies.map(describeSupply),
    staff: report.staff.map(({ staffMemberId, name, shifts, minutes, incomplete }) => ({
      id: staffMemberId,
      name,
      detail: [
        count(shifts, 'asistencia', 'asistencias'),
        ...(incomplete === 1 ? ['Falta una salida'] : []),
        ...(incomplete > 1 ? [`Faltan ${String(incomplete)} salidas`] : []),
      ].join(' · '),
      hours: formatDuration(minutes),
    })),
    offline: report.offlineMinutes > 0 ? formatDuration(report.offlineMinutes) : null,
  };
}

/** Con un toque se ven todos. */
export const topOf = (rows: readonly BarRow[], showAll: boolean): readonly BarRow[] =>
  showAll ? rows : rows.slice(0, TOP_PRODUCTS);

function describeDay(day: ReportDay) {
  return {
    id: day.id,
    name: `${weekdayName(day.labelDate)} ${dayLabel(day)}`,
    detail: `${count(day.orders, 'pedido', 'pedidos')} · ${formatMoney(day.sales)}`,
    result:
      day.expected === null || day.counted === null
        ? null
        : describeDifference(subtractMoney(day.counted, day.expected)),
    reason: day.differenceReason,
  };
}

function describeCancel({ orders, items, wasted, wastedAmount }: ReportCancel) {
  return {
    detail: [
      ...(orders > 0 ? [count(orders, 'pedido', 'pedidos')] : []),
      count(items, 'producto', 'productos'),
    ].join(' · '),
    waste:
      wasted > 0 ? `${count(wasted, 'ya hecho', 'ya hechos')}, ${formatMoney(wastedAmount)}` : null,
  };
}

function describeSupply({ supplyId, name, unit, used, counted }: ReportSupply) {
  return {
    id: supplyId,
    name,
    used: formatEstimate(used, unit),
    counted: counted === null ? 'Sin contar' : formatEstimate(counted, unit),
  };
}
