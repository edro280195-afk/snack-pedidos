import { HttpInterceptorFn } from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { tap } from 'rxjs';
import { API_URL } from '../api-base-url';
import { Session } from '../session/session';
import { readProblem } from './problem';

/** Respuestas que significan que lo que la app cree de la sesión ya no es cierto. */
const STALE_SESSION = new Set([
  'sign_in_required',
  'device_not_linked',
  'password_change_required',
  'password_sign_in_required',
]);

/** Manda las rutas /api a nuestro servidor con las cookies, y vuelve a leer la sesión si dejó de valer. */
export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/api/')) {
    return next(request);
  }

  const injector = inject(Injector);
  return next(request.clone({ url: inject(API_URL) + request.url, withCredentials: true })).pipe(
    tap({
      error: (error: unknown) => {
        if (STALE_SESSION.has(readProblem(error).code)) {
          void injector.get(Session).recover();
        }
      },
    }),
  );
};
