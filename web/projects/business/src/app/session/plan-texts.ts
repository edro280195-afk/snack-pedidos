import { PlanStatus } from 'shared';
import { MePlan } from '../api/types';
import { shortDate } from '../schedules/dates';

export const PLAN_NAMES: Readonly<Record<PlanStatus, string>> = {
  practice: 'Práctica',
  trial: 'Prueba',
  active: 'Al corriente',
  past_due: 'Vencido',
  suspended: 'En pausa',
};

/** Lo que el dueño tiene que saber de su plan sin ir a buscarlo. Vacío si todo está bien. */
export function planNotice({ status, lastDay, pausesOn, endsSoon }: MePlan): string | null {
  if (status === 'suspended') {
    return 'Tu plan está en pausa: no puedes abrir caja.';
  }

  if (status === 'past_due' && lastDay !== null && pausesOn !== null) {
    return `Tu plan terminó el ${shortDate(lastDay)}. Desde el ${shortDate(pausesOn)} no podrás abrir caja.`;
  }

  return endsSoon && lastDay !== null
    ? `${status === 'trial' ? 'Tu prueba' : 'Tu plan'} termina el ${shortDate(lastDay)}.`
    : null;
}
