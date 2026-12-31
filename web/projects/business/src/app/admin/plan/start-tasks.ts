import { PlanView } from '../../api/types';
import { guidePath } from '../../guide/guide-steps';
import { Task } from './task-list';

const MENU_STEP = guidePath(2);

export const startLabel = ({ paidUntil }: PlanView): string =>
  paidUntil === null ? 'Empezar prueba' : 'Empezar a vender';

/** Lo que hay que terminar antes de vender de verdad. */
export const startTasks = (plan: PlanView, atCounter: boolean): readonly Task[] => [
  {
    name: 'Arma tu menú',
    how: 'Agrega lo que vendes.',
    done: plan.hasProducts,
    icon: 'chips',
    path: MENU_STEP,
  },
  {
    name: 'Confirma tus precios',
    how: 'Todavía son de ejemplo.',
    done: plan.hasProducts && !plan.hasSamplePrices,
    icon: 'edit',
    path: MENU_STEP,
  },
  {
    name: 'Haz el corte de práctica',
    how: atCounter
      ? 'La caja de práctica sigue abierta.'
      : 'La caja de práctica sigue abierta. Ciérrala en la tableta del Mostrador.',
    done: !plan.hasOpenDay,
    icon: 'cash',
    path: atCounter ? '/mostrador/corte' : null,
  },
];
