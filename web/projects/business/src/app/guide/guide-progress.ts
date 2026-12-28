import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Session } from '../session/session';

/** Hasta dónde llegó el dueño en su arranque. Lo guarda la API. */
@Injectable({ providedIn: 'root' })
export class GuideProgress {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);

  /** Regresar a un paso anterior no borra lo avanzado. */
  async reach(step: number): Promise<void> {
    const { plan } = this.session.me();
    if (plan === null || step <= plan.onboardingStep) {
      return;
    }

    await firstValueFrom(this.http.put('/api/admin/plan/onboarding', { step }));
    await this.session.refresh();
  }
}
