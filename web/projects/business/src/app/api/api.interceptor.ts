import {
  HttpErrorResponse,
  HttpHeaders,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, last, map, tap, throwError } from 'rxjs';
import { API_URL } from '../api-base-url';
import { SafeStore } from '../session/safe-store';
import { Session } from '../session/session';
import { BLOCKED_TEXT, mayBeBlocked } from './blocked-text';
import { readProblem } from './problem';

/** Respuestas que significan que lo que la app cree de la sesión ya no es cierto. */
const STALE_SESSION = new Set([
  'sign_in_required',
  'device_not_linked',
  'password_change_required',
  'password_sign_in_required',
]);

/** El panel de plataforma tiene su propia sesión: lo que le pase no toca la de una tienda. */
const PLATFORM = '/api/platform/';

/** Cómo viajan las credenciales de la app instalada: vive en otra dirección y ahí no hay cookies. */
const TOKEN_HEADERS = ['X-Session-Token', 'X-Device-Token', 'X-Choice-Token'] as const;

/** Lo que manda la API para que se olvide una credencial. */
const FORGOTTEN = '-';

const HEALTH_TIMEOUT_MS = 4_000;

/**
 * Manda las rutas /api a nuestro servidor con sus credenciales, y vuelve a leer la sesión si dejó de valer. En el
 * navegador las credenciales son cookies; en la app instalada salen del almacén seguro de la tableta.
 */
export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/api/')) {
    return next(request);
  }

  const injector = inject(Injector);
  const safe = inject(SafeStore, { optional: true });
  const apiUrl = inject(API_URL);
  const url = apiUrl + request.url;
  const sent =
    safe === null
      ? request.clone({ url, withCredentials: true })
      : request.clone({ url, setHeaders: readTokens(safe) });
  return next(sent).pipe(
    catchError((error: unknown) => {
      const isUnanswered = error instanceof HttpErrorResponse && error.status === 0;
      if (!isUnanswered || !mayBeBlocked(request.url, request.body)) {
        return throwError(() => error);
      }

      // Si el servidor contesta, no faltó internet: lo que no pasó fue el texto.
      const health = new HttpRequest('GET', `${apiUrl}/health`, { timeout: HEALTH_TIMEOUT_MS });
      return next(health).pipe(
        last(),
        catchError(() => throwError(() => error)),
        map(() => {
          throw BLOCKED_TEXT;
        }),
      );
    }),
    tap({
      next: (event) => {
        if (safe !== null && event instanceof HttpResponse) {
          keepTokens(safe, event.headers);
        }
      },
      error: (error: unknown) => {
        if (safe !== null && error instanceof HttpErrorResponse) {
          keepTokens(safe, error.headers);
        }

        const { code } = readProblem(error);
        if (request.url.startsWith(PLATFORM)) {
          // Quien apenas pregunta si hay sesión decide solo a dónde ir.
          if (code === 'platform_sign_in_required' && request.url !== `${PLATFORM}me`) {
            void injector.get(Router).navigateByUrl('/plataforma/entrar');
          }
        } else if (STALE_SESSION.has(code)) {
          void injector.get(Session).recover();
        }
      },
    }),
  );
};

function readTokens(safe: SafeStore): Record<string, string> {
  return Object.fromEntries(
    TOKEN_HEADERS.flatMap((name) => {
      const token = safe.read(name);
      return token === null ? [] : [[name, token]];
    }),
  );
}

function keepTokens(safe: SafeStore, headers: HttpHeaders): void {
  for (const name of TOKEN_HEADERS) {
    const token = headers.get(name);
    if (token !== null && token !== safe.read(name)) {
      void safe.write(name, token === FORGOTTEN ? null : token);
    }
  }
}
