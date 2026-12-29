import { InjectionToken } from '@angular/core';

/**
 * Cómo pueden llegar los avisos a este teléfono:
 * - `ready`: basta con dar permiso.
 * - `needs-home`: iPhone o iPad; primero hay que agregar la página a inicio.
 * - `inside-app`: se abrió dentro de Facebook o Instagram, donde no hay avisos.
 * - `blocked`: dijo que no, y solo se cambia en los ajustes del navegador.
 * - `unsupported`: con la página abierta se entera igual.
 */
export type NoticeWay = 'ready' | 'needs-home' | 'inside-app' | 'blocked' | 'unsupported';

export interface Phone {
  readonly way: NoticeWay;
  readonly isApple: boolean;

  /**
   * Con la pantalla apagada y sin cargar, Android guarda los avisos de las páginas para ahorrar batería y los muestra
   * al volver a prenderla. Le pasa a toda página, instalada o no, aunque el aviso vaya marcado como urgente.
   */
  readonly delaysNotices: boolean;
}

/** Lo que se necesita saber del navegador. Aparte, para poder probar cada teléfono. */
export interface BrowserFacts {
  readonly userAgent: string;
  readonly touchPoints: number;
  readonly standalone: boolean;
  readonly canPush: boolean;
  readonly permission: NotificationPermission | null;
}

const INSIDE_APP =
  /\b(FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|TikTok|musical_ly|Snapchat)/;

/** Desde esta versión el iPhone acepta avisos de una página guardada en inicio. */
const FIRST_APPLE = [16, 4] as const;

export function readPhone(facts: BrowserFacts): Phone {
  // Un iPad se presenta como Mac; se distingue porque se toca.
  const isApple =
    /iPhone|iPad|iPod/.test(facts.userAgent) ||
    (facts.userAgent.includes('Macintosh') && facts.touchPoints > 1);
  return {
    isApple,
    way: wayOf(facts, isApple),
    delaysNotices: facts.userAgent.includes('Android'),
  };
}

function wayOf(facts: BrowserFacts, isApple: boolean): NoticeWay {
  if (INSIDE_APP.test(facts.userAgent)) {
    return 'inside-app';
  }

  if (facts.canPush) {
    return facts.permission === 'denied' ? 'blocked' : 'ready';
  }

  return isApple && !facts.standalone && isRecentApple(facts.userAgent)
    ? 'needs-home'
    : 'unsupported';
}

/** Un iPad que se presenta como Mac dice su versión en "Version/". */
function isRecentApple(userAgent: string): boolean {
  const found = /OS (\d+)[_.](\d+)/.exec(userAgent.replace(/Mac OS X [\d_.]+/, ''));
  const version = found ?? /Version\/(\d+)\.(\d+)/.exec(userAgent);
  if (version === null) {
    return false;
  }

  const [major, minor] = [Number(version[1]), Number(version[2])];
  return major > FIRST_APPLE[0] || (major === FIRST_APPLE[0] && minor >= FIRST_APPLE[1]);
}

export const READ_PHONE = new InjectionToken<() => Phone>('Cómo avisar a este teléfono', {
  factory: () => () =>
    readPhone({
      userAgent: navigator.userAgent,
      touchPoints: navigator.maxTouchPoints,
      standalone: matchMedia('(display-mode: standalone)').matches,
      canPush: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
      permission: 'Notification' in window ? Notification.permission : null,
    }),
});
