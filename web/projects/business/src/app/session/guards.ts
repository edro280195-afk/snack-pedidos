import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Me } from '../api/types';
import { Session } from './session';
import { startPath } from './start-path';

/** Deja pasar si se cumple la condición; si no, lleva a donde le toca a esa persona. */
function allowWhen(
  condition: (me: Me) => boolean,
  otherwise: (me: Me) => string = startPath,
): CanActivateFn {
  return async () => {
    const session = inject(Session);
    const router = inject(Router);
    await session.whenLoaded();
    const me = session.me();
    return condition(me) || router.parseUrl(otherwise(me));
  };
}

const isInside = (me: Me): boolean => me.person?.mustChangePassword === false;
const isOwner = (me: Me): boolean =>
  isInside(me) && me.person?.permissions.includes('manage_business') === true;

export const insideGuard = allowWhen(isInside);

/** Quien entró con PIN puede venir a poner su contraseña para administrar. */
export const signInGuard = allowWhen(
  (me) => me.device?.role !== 'tv' && (!me.person || me.person.signedInWith === 'pin'),
);

export const changePasswordGuard = allowWhen((me) => me.person?.mustChangePassword === true);
export const whoGuard = allowWhen(
  (me) => me.device !== null && me.device.role !== 'tv' && !me.person,
);
export const tvGuard = allowWhen((me) => !me.person && (!me.device || me.device.role === 'tv'));

export const ownerGuard = allowWhen(
  (me) => isOwner(me) && me.person?.signedInWith === 'password',
  (me) => (isOwner(me) ? '/entrar?para=administrar' : startPath(me)),
);
