import {
  HttpErrorResponse,
  HttpHeaders,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { API_URL } from '../api-base-url';
import { SafeStore } from '../session/safe-store';
import { Session } from '../session/session';
import { readProblem } from './problem';
import { safeJson } from './safe-json';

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
  const url = inject(API_URL) + request.url;
  const ready = withSafeText(request);
  const sent =
    safe === null
      ? ready.clone({ url, withCredentials: true })
      : ready.clone({ url, setHeaders: readTokens(safe) });
  return next(sent).pipe(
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

function withSafeText(request: HttpRequest<unknown>): HttpRequest<unknown> {
  const json = request.serializeBody();
  if (typeof json !== 'string' || request.detectContentTypeHeader() !== 'application/json') {
    return request;
  }

  const body = safeJson(json);
  return body === json
    ? request
    : request.clone({ body, setHeaders: { 'Content-Type': 'application/json' } });
}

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
