import { Me } from '../api/types';

/** Quien vende, en una tableta de mostrador. */
export function worksAtCounter(me: Me): boolean {
  return (
    me.device?.role === 'counter' &&
    me.person?.mustChangePassword === false &&
    me.person.permissions.includes('sell')
  );
}

/** A dónde va cada quien al abrir la app. */
export function startPath(me: Me): string {
  if (me.person) {
    return me.person.mustChangePassword
      ? '/cambiar-contrasena'
      : worksAtCounter(me)
        ? '/mostrador'
        : '/';
  }

  if (!me.device) {
    return '/entrar';
  }

  return me.device.role === 'tv' ? '/tele' : '/quien';
}
