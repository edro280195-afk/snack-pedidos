import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DayRange } from '../../api/types';

/** Lo que se puede abrir en Excel, con el nombre que lleva el archivo. */
export const REPORT_FILES = [
  { kind: 'orders', name: 'Pedidos', file: 'pedidos' },
  { kind: 'days', name: 'Cortes', file: 'cortes' },
  { kind: 'products', name: 'Productos', file: 'productos' },
  { kind: 'movements', name: 'Entradas y salidas', file: 'entradas-y-salidas' },
  { kind: 'cancellations', name: 'Cancelaciones', file: 'cancelaciones' },
  { kind: 'supplies', name: 'Insumos', file: 'insumos' },
  { kind: 'staff', name: 'Horas del personal', file: 'horas' },
] as const;

export type ReportFile = (typeof REPORT_FILES)[number];

@Injectable({ providedIn: 'root' })
export class ReportDownloads {
  private readonly http = inject(HttpClient);

  /** Se pide con la sesión y luego se guarda: un enlace directo no llevaría las credenciales. */
  async save({ kind, file }: ReportFile, { from, to }: DayRange): Promise<void> {
    const content = await firstValueFrom(
      this.http.get(`/api/admin/reports/${kind}`, { params: { from, to }, responseType: 'blob' }),
    );
    const link = document.createElement('a');
    link.href = URL.createObjectURL(content);
    link.download = `${file}-${from === to ? from : `${from}-a-${to}`}.csv`;
    link.click();
    // Unos segundos para que el navegador alcance a leerlo.
    setTimeout(() => {
      URL.revokeObjectURL(link.href);
    }, 10_000);
  }
}
