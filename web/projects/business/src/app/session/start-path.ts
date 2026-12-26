import { Me } from '../api/types';

/** A dónde va cada quien al abrir la app. */
export function startPath(me: Me): string {
  if (me.person) {
    return me.person.mustChangePassword ? '/cambiar-contrasena' : '/';
  }

  if (!me.device) {
    return '/entrar';
  }

  return me.device.role === 'tv' ? '/tele' : '/quien';
}
