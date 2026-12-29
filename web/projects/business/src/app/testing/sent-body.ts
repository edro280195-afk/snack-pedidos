import { HttpRequest } from '@angular/common/http';

/** Lo que mandó la app, como lo lee la API: si trae signos raros, el JSON viaja ya escrito. */
export function sentBody({ body }: HttpRequest<unknown>): unknown {
  return typeof body === 'string' ? JSON.parse(body) : body;
}
