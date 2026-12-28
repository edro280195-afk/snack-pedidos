import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Person, workedMinutes } from 'shared';
import { AttendanceKind, AttendanceReceipt } from '../api/types';
import { OfflineAccess, Proof } from '../session/offline-access';
import { Session } from '../session/session';
import { ShopStore } from '../shop/shop-store';

/** Se conserva mientras no se sepa si llegó: así volver a intentar no registra dos veces. */
interface Attempt {
  readonly personId: string;
  readonly kind: AttendanceKind;
  readonly commandId: string;
  readonly attendanceId: string;
}

export interface Marked extends AttendanceReceipt {
  /** Se guardó en la tableta, sin internet. */
  readonly offline: boolean;
}

/** Registra la hora de una persona sin quitarle la tableta a quien la tiene. */
@Injectable({ providedIn: 'root' })
export class AttendanceMarks {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly access = inject(OfflineAccess);
  private readonly shop = inject(ShopStore);
  private attempt: Attempt | null = null;

  async mark(person: Person, kind: AttendanceKind, proof: Proof): Promise<Marked> {
    const attempt = this.attemptFor(person.id, kind);
    try {
      const { commandId, attendanceId } = attempt;
      const receipt = await firstValueFrom(
        this.http.post<AttendanceReceipt>(
          '/api/device/attendance',
          { commandId, attendanceId, staffMemberId: person.id, kind, ...proof },
          this.session.patience(),
        ),
      );
      this.attempt = null;
      this.shop.noteAttendance(person.id, kind === 'in' ? receipt.checkInAt : null);
      if ('pin' in proof) {
        void this.access.rememberPin(person, proof.pin);
      }

      return { ...receipt, offline: false };
    } catch (error: unknown) {
      if (this.session.canGoOnWithout(error)) {
        return await this.markOffline(person, attempt, proof);
      }

      if (!mayHaveArrived(error)) {
        this.attempt = null;
      }

      throw error;
    }
  }

  private async markOffline(
    person: Person,
    { commandId, attendanceId, kind }: Attempt,
    proof: Proof,
  ): Promise<Marked> {
    await this.access.verify(person.id, proof);
    const at = await this.shop.markOffline(person.id, commandId, { attendanceId, kind });
    this.attempt = null;
    const checkInAt = kind === 'in' ? at : (person.checkedInAt ?? at);
    return kind === 'in'
      ? { checkInAt, checkOutAt: null, minutes: null, offline: true }
      : { checkInAt, checkOutAt: at, minutes: workedMinutes(checkInAt, at), offline: true };
  }

  private attemptFor(personId: string, kind: AttendanceKind): Attempt {
    if (this.attempt?.personId !== personId || this.attempt.kind !== kind) {
      this.attempt = {
        personId,
        kind,
        commandId: crypto.randomUUID(),
        attendanceId: crypto.randomUUID(),
      };
    }

    return this.attempt;
  }
}

/** Se cortó antes de saber la respuesta. */
function mayHaveArrived(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 0 || error.status >= 500);
}
