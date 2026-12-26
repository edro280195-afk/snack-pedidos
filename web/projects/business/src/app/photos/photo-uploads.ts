import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, MonoTypeOperatorFunction, retry, throwError, timer } from 'rxjs';
import { PhotoReady, PhotoStarted } from '../api/types';

const RETRIES = 2;
const RETRY_MS = 800;

/** Con señal débil una llamada se pierde y la siguiente pasa. Repetir la subida o el final no duplica nada. */
const retryOffline = <T>(): MonoTypeOperatorFunction<T> =>
  retry({
    count: RETRIES,
    delay: (error: unknown) =>
      error instanceof HttpErrorResponse && error.status === 0
        ? timer(RETRY_MS)
        : throwError(() => error),
  });

/** Sube una foto ya preparada directo al almacén y espera a que la API la revise y la publique. */
@Injectable({ providedIn: 'root' })
export class PhotoUploads {
  private readonly http = inject(HttpClient);

  async send(file: Blob): Promise<PhotoReady> {
    const { id, uploadUrl } = await firstValueFrom(
      this.http.post<PhotoStarted>('/api/admin/photos', {
        contentType: file.type,
        size: file.size,
      }),
    );
    await firstValueFrom(
      this.http
        .put(uploadUrl, file, { headers: { 'Content-Type': file.type }, responseType: 'text' })
        .pipe(retryOffline()),
    );
    return firstValueFrom(
      this.http.post<PhotoReady>(`/api/admin/photos/${id}/complete`, null).pipe(retryOffline()),
    );
  }
}
