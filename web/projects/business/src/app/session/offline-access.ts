import { inject, Injectable } from '@angular/core';
import { Person } from 'shared';
import { AppProblem } from '../api/problem';
import { DevicePerson, MePerson } from '../api/types';
import { SafeStore } from './safe-store';

const STORED_AS = 'personal';
const ROUNDS = 210_000;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;

export type Proof = { readonly pin: string } | { readonly password: string };

interface Fingerprint {
  readonly salt: string;
  readonly hash: string;
  /** Cambia en la API con el PIN o la contraseña. Vacío hasta que llega el estado de la tienda. */
  readonly stamp: string | null;
}

interface Known {
  readonly person: MePerson;
  readonly pin: Fingerprint | null;
  readonly password: Fingerprint | null;
  readonly failures: number;
  readonly lockedUntil: number;
}

const NOT_KNOWN = 'Sin internet solo entra quien ya usó su PIN en esta tableta.';

/**
 * Quién puede entrar en esta tableta sin internet: solo quien ya demostró aquí quién es. Se guarda una huella de su PIN,
 * nunca el PIN, y deja de servir en cuanto cambia o el dueño le quita el acceso.
 */
@Injectable({ providedIn: 'root' })
export class OfflineAccess {
  private readonly safe = inject(SafeStore, { optional: true });
  private known: readonly Known[] = this.read();
  /** El personal como lo dijo la API la última vez. */
  private staff: readonly Person[] = [];

  /** Los que pueden tocar su nombre y poner su PIN. */
  people(): readonly DevicePerson[] {
    return this.known
      .filter((entry) => entry.pin !== null)
      .map(({ person: { id, name, color } }) => ({ id, name, color, hasPin: true }));
  }

  /** La API acaba de confirmar que es esa persona. */
  async remember(person: MePerson, proof: Proof): Promise<void> {
    if (this.safe === null) {
      return;
    }

    const stamp = this.staff.find((one) => one.id === person.id)?.accessStamp ?? null;
    const fingerprint = { ...(await takeFingerprint(secretOf(proof))), stamp };
    const before = this.known.find((entry) => entry.person.id === person.id);
    await this.write([
      ...this.known.filter((entry) => entry !== before),
      {
        person,
        pin: 'pin' in proof ? fingerprint : (before?.pin ?? null),
        password: 'password' in proof ? fingerprint : (before?.password ?? null),
        failures: 0,
        lockedUntil: 0,
      },
    ]);
  }

  /** Alguien usó su PIN sin tomar la tableta, al registrar su entrada. También la conoce para cuando no haya internet. */
  rememberPin({ id, name, color, role, permissions }: Person, pin: string): Promise<void> {
    const before = this.known.find((entry) => entry.person.id === id)?.person;
    return this.remember(
      {
        id,
        name,
        color,
        role,
        permissions,
        signedInWith: 'pin',
        hasPin: true,
        hasUser: before?.hasUser ?? false,
        mustChangePassword: false,
      },
      { pin },
    );
  }

  /** Regresa a la persona si el PIN o la contraseña coinciden con lo que se recuerda. */
  async verify(personId: string, proof: Proof): Promise<MePerson> {
    const known = this.known.find((entry) => entry.person.id === personId);
    const expected = 'pin' in proof ? known?.pin : known?.password;
    if (!known || !expected) {
      throw new AppProblem('not_known_here', NOT_KNOWN);
    }

    const now = Date.now();
    if (known.lockedUntil > now) {
      const minutes = Math.ceil((known.lockedUntil - now) / 60_000);
      throw new AppProblem('locked', `Demasiados intentos. Espera ${String(minutes)} min.`);
    }

    if ((await takeFingerprint(secretOf(proof), expected.salt)).hash === expected.hash) {
      await this.replace(known, { failures: 0, lockedUntil: 0 });
      return known.person;
    }

    const failures = known.failures + 1;
    const locks = failures >= MAX_FAILURES;
    await this.replace(known, {
      failures: locks ? 0 : failures,
      lockedUntil: locks ? now + LOCK_MS : 0,
    });
    throw 'pin' in proof
      ? new AppProblem('wrong_pin', 'PIN incorrecto')
      : new AppProblem('wrong_password', 'Contraseña incorrecta');
  }

  /** Llegó el personal de la tienda: se olvida a quien ya no está y a quien cambió su PIN o su contraseña. */
  async review(people: readonly Person[]): Promise<void> {
    this.staff = people;
    const reviewed = this.known.flatMap((entry): readonly Known[] => {
      const person = people.find((one) => one.id === entry.person.id);
      const pin = person ? renew(entry.pin, person.accessStamp) : null;
      const password = person ? renew(entry.password, person.accessStamp) : null;
      if (!person || (pin === null && password === null)) {
        return [];
      }

      const { name, color, role, permissions } = person;
      return [
        {
          ...entry,
          pin,
          password,
          person: { ...entry.person, name, color: color ?? entry.person.color, role, permissions },
        },
      ];
    });
    if (JSON.stringify(reviewed) !== JSON.stringify(this.known)) {
      await this.write(reviewed);
    }
  }

  /** La tableta ya no es de esta tienda. */
  async forget(): Promise<void> {
    if (this.known.length > 0) {
      await this.write([]);
    }
  }

  private async replace(known: Known, changes: Partial<Known>): Promise<void> {
    await this.write(
      this.known.map((entry) =>
        entry.person.id === known.person.id ? { ...entry, ...changes } : entry,
      ),
    );
  }

  private read(): readonly Known[] {
    const text = this.safe?.read(STORED_AS) ?? null;
    return text === null ? [] : (JSON.parse(text) as readonly Known[]);
  }

  private async write(known: readonly Known[]): Promise<void> {
    this.known = known;
    await this.safe?.write(STORED_AS, known.length === 0 ? null : JSON.stringify(known));
  }
}

/** Una huella vale mientras la API diga que esa persona no ha cambiado su PIN ni su contraseña. */
function renew(fingerprint: Fingerprint | null, stamp: string | null): Fingerprint | null {
  return fingerprint === null || (fingerprint.stamp !== null && fingerprint.stamp !== stamp)
    ? null
    : { ...fingerprint, stamp };
}

function secretOf(proof: Proof): string {
  return 'pin' in proof ? proof.pin : proof.password;
}

async function takeFingerprint(secret: string, salt = newSalt()): Promise<Fingerprint> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt), iterations: ROUNDS },
    key,
    256,
  );
  return { salt, hash: toHex(new Uint8Array(bits)), stamp: null };
}

const newSalt = (): string => toHex(crypto.getRandomValues(new Uint8Array(16)));

const toHex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

const fromHex = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
