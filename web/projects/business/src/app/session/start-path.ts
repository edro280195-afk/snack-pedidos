import { Me } from '../api/types';

/** Quien vende, en una tableta de mostrador. */
export function worksAtCounter(me: Me): boolean {
  return (
    me.device?.role === 'counter' &&
    me.person?.mustChangePassword === false &&
    me.person.permissions.includes('sell')
  );
}

/** Quien prepara, en una tableta de cocina. */
export function worksInKitchen(me: Me): boolean {
  return (
    me.device?.role === 'kitchen' &&
    me.person?.mustChangePassword === false &&
    me.person.permissions.includes('prepare')
  );
}

/** A dónde va cada quien al abrir la app. */
export function startPath(me: Me): string {
  if (me.person) {
    return me.person.mustChangePassword
      ? '/cambiar-contrasena'
      : worksAtCounter(me)
        ? '/mostrador'
        : worksInKitchen(me)
          ? '/cocina'
          : '/';
  }

  if (!me.device) {
    return '/entrar';
  }

  return me.device.role === 'tv' ? '/tele' : '/quien';
}
