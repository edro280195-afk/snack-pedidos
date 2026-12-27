import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { SafeStore } from '../session/safe-store';

/** Cifrado con una llave que vive en el chip de seguridad de la tableta y no sale de ahí. */
export class KeystoreSafe extends SafeStore {
  private last: Promise<void> = Promise.resolve();

  private constructor(private readonly values: Map<string, string>) {
    super();
  }

  /** Lee todo antes de que la app arranque. */
  static async open(): Promise<KeystoreSafe> {
    await SecureStorage.setKeyPrefix('antojo:');
    const values = new Map<string, string>();
    for (const name of await SecureStorage.keys()) {
      const value = await SecureStorage.getItem(name);
      if (value !== null) {
        values.set(name, value);
      }
    }

    return new KeystoreSafe(values);
  }

  read(name: string): string | null {
    return this.values.get(name) ?? null;
  }

  write(name: string, value: string | null): Promise<void> {
    if (this.read(name) === value) {
      return this.last;
    }

    if (value === null) {
      this.values.delete(name);
    } else {
      this.values.set(name, value);
    }

    // En orden: la última credencial que mandó la API es la que se queda.
    const saving = this.last.then(() =>
      value === null ? SecureStorage.removeItem(name) : SecureStorage.setItem(name, value),
    );
    this.last = saving.catch(() => undefined);
    return saving;
  }
}
