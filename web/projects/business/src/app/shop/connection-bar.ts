import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from 'shared';
import { ConfirmPerson } from '../session/confirm-person';
import { Session } from '../session/session';
import { Notices } from '../ui/notices';
import { Sheet } from '../ui/sheet';
import { ReviewSheet } from './review-sheet';
import { ShopStore } from './shop-store';

/** Qué pasa con el internet y qué falta por enviar. Con todo al corriente no se ve. */
@Component({
  selector: 'app-connection-bar',
  imports: [ConfirmPerson, Icon, ReviewSheet, RouterLink, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      flex: none;
      color: var(--tinta);
    }

    div {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px 16px;
      min-height: 56px;
      padding: 6px 16px;
      background: var(--elote);
      font-weight: 700;
      text-align: center;
    }

    .stopped {
      background: var(--rojo);
      color: var(--blanco);
    }

    .sending {
      background: var(--agua-suave);
    }

    div + div {
      border-top: 2px solid var(--blanco);
    }

    p {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .button {
      min-height: 56px;
      background: var(--blanco);
      color: var(--tinta);
    }
  `,
  template: `
    @if (!shop.online()) {
      <div [class.stopped]="!shop.worksOffline">
        <p role="alert"><al-icon name="wifi-off" [size]="22" /> {{ offlineText() }}</p>
        @if (screen() === 'counter' && shop.worksOffline && shop.hasKitchen()) {
          <a class="button" routerLink="/mostrador/cocina">Ver cocina aquí</a>
        }
      </div>
    } @else if (shop.catchingUp()) {
      <div class="sending">
        <p role="status">
          <al-icon name="transfer" [size]="22" />
          {{ shop.unsent() > 0 ? 'Enviando ' + shop.unsent() + '…' : 'Enviando…' }}
        </p>
      </div>
    } @else if (session.unconfirmed()) {
      <div>
        <p role="status"><al-icon name="key" [size]="22" /> Volvió el internet.</p>
        @if (hasPin()) {
          <button type="button" class="button" (click)="sheet.set('pin')">Pon tu PIN</button>
        } @else {
          <button type="button" class="button" (click)="enterAgain()">Entra otra vez</button>
        }
      </div>
    }

    @if (shop.refused().length > 0) {
      <div>
        <p role="status">
          <al-icon name="warning" [size]="22" />
          {{
            shop.refused().length === 1
              ? '1 cambio no se guardó'
              : shop.refused().length + ' cambios no se guardaron'
          }}
        </p>
        <button type="button" class="button" (click)="sheet.set('review')">Revisar</button>
      </div>
    }

    @switch (sheet()) {
      @case ('pin') {
        <app-sheet heading="Confirma quién eres" (closed)="sheet.set(null)">
          <app-confirm-person (confirmed)="sheet.set(null)" />
        </app-sheet>
      }
      @case ('review') {
        <app-review-sheet (closed)="sheet.set(null)" />
      }
    }
  `,
})
export class ConnectionBar {
  /** Cocina abierta en el mostrador también es "kitchen". */
  readonly screen = input.required<'counter' | 'kitchen'>();
  readonly atCounter = input(true);

  protected readonly shop = inject(ShopStore);
  protected readonly session = inject(Session);
  private readonly notices = inject(Notices);
  protected readonly sheet = signal<'pin' | 'review' | null>(null);
  protected readonly hasPin = computed(
    () => (this.session.business()?.pinEnabled && this.session.person()?.hasPin) ?? false,
  );

  protected readonly offlineText = computed(() => {
    if (this.screen() === 'kitchen') {
      return this.atCounter()
        ? 'Sin internet. Solo ves los pedidos de esta tableta.'
        : 'Sin internet. No llegan pedidos nuevos hasta que vuelva.';
    }

    if (!this.shop.worksOffline) {
      return 'Sin internet. No se pueden tomar pedidos hasta que vuelva.';
    }

    return this.shop.hasKitchen()
      ? 'Sin internet. Sigue vendiendo. Cocina no recibe pedidos.'
      : 'Sin internet. Sigue vendiendo.';
  });

  protected async enterAgain(): Promise<void> {
    try {
      await this.session.signOut();
    } catch {
      this.notices.warn('Sin internet. Intenta de nuevo.');
    }
  }
}
