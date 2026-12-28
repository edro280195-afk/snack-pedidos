import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Me } from '../api/types';
import { Television } from '../tv/television';
import { Session } from './session';
import { startPath, worksAtCounter, worksInKitchen } from './start-path';

/** Deja pasar si se cumple la condición; si no, lleva a donde le toca a esa persona. */
function allowWhen(
  condition: (me: Me) => boolean,
  otherwise: (me: Me, wanted: string) => string = startPath,
): CanActivateFn {
  return async (_, state) => {
    const session = inject(Session);
    const router = inject(Router);
    await session.whenLoaded();
    const me = session.me();
    return condition(me) || router.parseUrl(otherwise(me, state.url));
  };
}

const isInside = (me: Me): boolean => me.person?.mustChangePassword === false;
const isOwner = (me: Me): boolean =>
  isInside(me) && me.person?.permissions.includes('manage_business') === true;

export const insideGuard = allowWhen(isInside);
export const counterGuard = allowWhen(worksAtCounter);
export const kitchenGuard = allowWhen(worksInKitchen);

/** Quien entró con PIN puede venir a poner su contraseña para administrar. */
const canSignIn = allowWhen(
  (me) => me.device?.role !== 'tv' && (!me.person || me.person.signedInWith === 'pin'),
);

/** En una tele nadie teclea una contraseña con el control remoto: siempre enseña su código. */
export const signInGuard: CanActivateFn = (route, state) =>
  inject(Television, { optional: true }) === null
    ? canSignIn(route, state)
    : inject(Router).parseUrl('/tele');

export const changePasswordGuard = allowWhen((me) => me.person?.mustChangePassword === true);
export const whoGuard = allowWhen(
  (me) => me.device !== null && me.device.role !== 'tv' && !me.person,
);

/** Cualquiera registra su hora en una tableta de la tienda, aunque la tenga otra persona. */
export const attendanceGuard = allowWhen((me) => me.device !== null && me.device.role !== 'tv');
export const tvGuard = allowWhen((me) => !me.person && (!me.device || me.device.role === 'tv'));

/** Menú, cortes y horarios: el dueño y el encargado. Lo demás de Administración lo cuida `ownerGuard`. */
export const adminGuard = allowWhen(
  (me) => isInside(me) && me.person?.permissions.includes('see_reports') === true,
);

const isOwnerWithPassword = (me: Me): boolean =>
  isOwner(me) && me.person?.signedInWith === 'password';
const askPassword = (wanted: string): string => `/entrar?para=${encodeURIComponent(wanted)}`;

export const ownerGuard = allowWhen(isOwnerWithPassword, (me, wanted) =>
  isOwner(me) ? askPassword(wanted) : startPath(me),
);

/** El encargado no ve a las personas: Personal le abre en los turnos. */
export const peopleGuard = allowWhen(isOwnerWithPassword, (me, wanted) =>
  isOwner(me) ? askPassword(wanted) : '/administrar/personal/turnos',
);
