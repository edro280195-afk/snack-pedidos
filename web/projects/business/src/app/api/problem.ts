import { HttpErrorResponse } from '@angular/common/http';

/** Qué salió mal, listo para mostrarse. El código dice a la app qué hacer. */
export interface Problem {
  readonly code: string;
  readonly message: string;
}

export const OFFLINE: Problem = {
  code: 'offline',
  message: 'Sin internet. Revisa tu conexión e intenta de nuevo.',
};

export function readProblem(error: unknown): Problem {
  if (!(error instanceof HttpErrorResponse)) {
    return { code: 'unexpected', message: 'Algo falló. Intenta de nuevo.' };
  }

  if (error.status === 0) {
    return OFFLINE;
  }

  const body: unknown = error.error;
  return {
    code: readText(body, 'code') ?? `http_${String(error.status)}`,
    message: readText(body, 'title') ?? 'Algo falló. Intenta de nuevo.',
  };
}

function readText(body: unknown, key: string): string | undefined {
  if (typeof body !== 'object' || body === null || !(key in body)) {
    return undefined;
  }

  const value: unknown = (body as Record<string, unknown>)[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
