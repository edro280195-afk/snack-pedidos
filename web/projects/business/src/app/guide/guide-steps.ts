import { MePlan } from '../api/types';

/** El arranque guiado. Se puede dejar a medias y seguir otro día, desde cualquier equipo. */
export const GUIDE_STEPS = [
  { path: 'negocio', title: 'Tu negocio', hint: 'Así te van a ver tus clientes.' },
  { path: 'menu', title: 'Tu menú', hint: 'Pon tus precios. Todo se puede cambiar después.' },
  { path: 'fotos', title: 'Tus fotos', hint: 'Con fotos es más fácil no equivocarse.' },
  { path: 'equipo', title: 'Tu gente', hint: 'Agrega a quien vende y a quien prepara.' },
  { path: 'pin', title: 'Tu PIN', hint: 'Para entrar rápido en las tabletas. Es opcional.' },
  {
    path: 'pantallas',
    title: 'Tus pantallas',
    hint: 'Una tableta para vender y otra para cocina.',
  },
] as const;

/** Lo que se guarda al terminar los seis. */
export const GUIDE_DONE = GUIDE_STEPS.length + 1;

export const guidePath = (step: number): string => {
  const index = Math.min(Math.max(step, 1), GUIDE_STEPS.length) - 1;
  return `/empezar/${GUIDE_STEPS[index].path}`;
};

export const isGuideOpen = (plan: MePlan | null): plan is MePlan =>
  plan !== null && plan.onboardingStep < GUIDE_DONE;
