import { inject, Injectable, signal } from '@angular/core';
import { Session } from '../session/session';

export const LOUDEST = 5;

interface Saved {
  readonly categoryId: string | null;
  readonly volume: number;
}

const START: Saved = { categoryId: null, volume: 3 };

/** Cómo dejó cada quien su tableta de cocina: qué parte ve y qué tan fuerte suena. Se recuerda en ese equipo. */
@Injectable({ providedIn: 'root' })
export class Station {
  private readonly session = inject(Session);
  private readonly saved = signal(START);

  readonly settings = this.saved.asReadonly();

  private get key(): string {
    return `antojo:cocina:${this.session.device()?.id ?? ''}`;
  }

  load(): void {
    const text = localStorage.getItem(this.key);
    this.saved.set(text === null ? START : { ...START, ...(JSON.parse(text) as Partial<Saved>) });
  }

  showOnly(categoryId: string | null): void {
    this.change({ categoryId });
  }

  louder(): void {
    this.change({ volume: Math.min(LOUDEST, this.saved().volume + 1) });
  }

  softer(): void {
    this.change({ volume: Math.max(0, this.saved().volume - 1) });
  }

  private change(change: Partial<Saved>): void {
    this.saved.update((saved) => ({ ...saved, ...change }));
    localStorage.setItem(this.key, JSON.stringify(this.saved()));
  }
}
