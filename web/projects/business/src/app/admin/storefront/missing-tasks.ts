import { describeOpenings } from 'shared';
import { OpeningHours, PlanView } from '../../api/types';
import { describeSpecialDay, rangesOf } from '../hours/hours-texts';
import { startLabel, startTasks } from '../plan/start-tasks';
import { Task } from '../plan/task-list';

const PLAN = '/administrar/ajustes/plan';

interface Place {
  readonly plan: PlanView;
  readonly hours: OpeningHours;
  readonly takesOrders: boolean;
  /** Este mismo equipo es una tableta de Mostrador. */
  readonly atCounter: boolean;
}

/** Lo que separa a la tienda de aparecer y de recibir pedidos, en el orden en que toca. Vacío si no falta nada. */
export function missingTasks({ plan, hours, takesOrders, atCounter }: Place): readonly Task[] {
  if (plan.status === 'suspended') {
    return [{ name: 'Paga tu plan', how: 'Está en pausa.', done: false, icon: 'card', path: PLAN }];
  }

  const sells = !plan.isPractice && plan.hasOpenDay;
  const toStart: readonly Task[] = plan.isPractice
    ? [
        ...startTasks(plan, atCounter).filter((task) => !task.done),
        {
          name: startLabel(plan),
          how: 'Se acaba la práctica y lo que vendas ya cuenta.',
          done: false,
          icon: 'card',
          path: PLAN,
        },
      ]
    : [];
  const toSell: readonly Task[] =
    takesOrders && !sells
      ? [
          {
            name: 'Abre caja',
            how: plan.isPractice
              ? 'Cuando ya hayas empezado. Sin caja abierta nadie te puede pedir.'
              : atCounter
                ? 'Sin caja abierta nadie te puede pedir.'
                : 'En la tableta del Mostrador. Sin caja abierta nadie te puede pedir.',
            done: false,
            icon: 'cash',
            path: atCounter && !plan.isPractice ? '/mostrador' : null,
          },
          {
            name: 'Revisa tu horario',
            how: todayText(hours),
            done: false,
            icon: 'clock',
            path: '/administrar/horario',
          },
        ]
      : [];
  return [...toStart, ...toSell];
}

function todayText({ today, week, specialDays }: OpeningHours): string {
  const special = specialDays.find(({ date }) => date === today);
  if (week.length === 0 && special === undefined) {
    return 'No lo has puesto. Te pueden pedir mientras la caja esté abierta.';
  }

  // La fecha viene sola, sin hora: se lee en UTC para que el día no cambie.
  const ranges = rangesOf(week, new Date(`${today}T00:00:00Z`).getUTCDay());
  const closed = special === undefined ? ranges.length === 0 : special.opensAt === null;
  const text = special === undefined ? describeOpenings(ranges) : describeSpecialDay(special);
  return closed
    ? 'Hoy no abres, así que nadie te puede pedir.'
    : `Fuera de él nadie te puede pedir. Hoy: ${text}`;
}
