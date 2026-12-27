import { SafeStore } from '../session/safe-store';

/** El almacén seguro de la tableta, en memoria. */
export class MemorySafe extends SafeStore {
  readonly values = new Map<string, string>();

  read(name: string): string | null {
    return this.values.get(name) ?? null;
  }

  write(name: string, value: string | null): Promise<void> {
    if (value === null) {
      this.values.delete(name);
    } else {
      this.values.set(name, value);
    }

    return Promise.resolve();
  }
}
