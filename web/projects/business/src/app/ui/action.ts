import { signal } from '@angular/core';
import { readProblem } from '../api/problem';

/** Una operación con el servidor: evita el doble toque y guarda el error para mostrarlo. */
export class Action {
  readonly busy = signal(false);
  readonly problem = signal<string | null>(null);

  /** Regresa si salió bien. */
  async run(work: () => Promise<void>): Promise<boolean> {
    if (this.busy()) {
      return false;
    }

    this.busy.set(true);
    this.problem.set(null);
    try {
      await work();
      return true;
    } catch (error: unknown) {
      this.problem.set(readProblem(error).message);
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
