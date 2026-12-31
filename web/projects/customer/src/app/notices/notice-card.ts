import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { copyText, Icon } from 'shared';
import { OrderLink, problemText } from '../order/order-api';
import { Store } from '../order/order-page.types';
import { HomeIcon } from './home-icon';
import { HomeSteps } from './home-steps';
import { READ_PHONE } from './phone';
import { Push } from './push';

/** "Avísame cuando esté listo", según lo que permita cada teléfono. Lo que se le ponga dentro queda bajo el mensaje. */
@Component({
  selector: 'app-notice-card',
  imports: [HomeSteps, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      gap: 12px;
    }

    .button-primary {
      width: 100%;
      min-height: 64px;
      padding: 8px 12px;
      font-size: 19px;
      line-height: 1.2;
    }

    .calm {
      display: flex;
      gap: 12px;
      align-items: center;
      font-size: 18px;
      font-weight: 600;
      line-height: 1.3;
    }

    .slow {
      font-size: 17px;
      line-height: 1.35;
    }

    .button:not(.button-primary) {
      justify-self: start;
      min-height: var(--touch-customer);
    }

    [role='alert'] {
      color: var(--rojo);
      font-weight: 700;
    }
  `,
  template: `
    @if (on()) {
      <p class="calm" role="status">
        <al-icon name="bell" [size]="28" /> Te avisaremos {{ when() }}.
      </p>
      @if (isAndroid) {
        <p class="slow">
          Si guardas el celular, el aviso puede tardar. Con esta página abierta lo ves al momento.
        </p>
      }
    } @else {
      @switch (way()) {
        @case ('ready') {
          <button
            type="button"
            class="button button-primary"
            [disabled]="busy()"
            (click)="turnOn()"
          >
            <al-icon name="bell" [size]="26" /> Avísame {{ when() }}
          </button>
        }
        @case ('needs-home') {
          <button type="button" class="button button-primary" (click)="showSteps()">
            <al-icon name="bell" [size]="26" /> Avísame {{ when() }}
          </button>
        }
        @case ('inside-app') {
          <p class="calm">
            <al-icon name="bell" [size]="28" /> Para recibir el aviso, ábrelo en {{ browser }}.
          </p>
          <button type="button" class="button" (click)="copy()">
            <al-icon name="copy" [size]="22" /> {{ copied() ? 'Enlace copiado' : 'Copiar enlace' }}
          </button>
        }
        @default {
          <p class="calm"><al-icon name="bell" [size]="28" /> Déjala abierta y aquí te avisamos.</p>
        }
      }
    }
    @if (problem(); as text) {
      <p role="alert">{{ text }}</p>
    }
    <ng-content />
    @if (on()) {
      <button type="button" class="button" [disabled]="busy()" (click)="turnOff()">
        Ya no avisarme
      </button>
    }
    @if (steps()) {
      <app-home-steps (closed)="steps.set(false)" />
    }
  `,
})
export class NoticeCard {
  readonly link = input.required<OrderLink>();
  readonly store = input.required<Store>();

  /** Lo que está esperando. Con el mismo permiso le llega todo lo de este pedido. */
  readonly when = input('cuando esté listo');

  /** La API ya sabe a dónde avisar a este cliente. */
  readonly active = input.required<boolean>();
  readonly changed = output();

  private readonly push = inject(Push);
  private readonly homeIcon = inject(HomeIcon);
  private readonly document = inject(DOCUMENT);
  private readonly readPhone = inject(READ_PHONE);
  private readonly phone = signal(this.readPhone());

  protected readonly browser = this.phone().isApple ? 'Safari' : 'Chrome';
  protected readonly isAndroid = this.phone().isAndroid;
  protected readonly way = computed(() => this.phone().way);

  /** Si quitó el permiso desde el navegador, la API todavía no lo sabe. */
  protected readonly on = computed(() => this.active() && this.way() !== 'blocked');
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly steps = signal(false);
  protected readonly copied = signal(false);

  protected turnOn(): Promise<void> {
    return this.run(() => this.push.turnOn(this.link(), this.store().pushKey));
  }

  protected turnOff(): Promise<void> {
    return this.run(() => this.push.turnOff(this.link()));
  }

  protected showSteps(): void {
    this.steps.set(true);
    void this.homeIcon.prepare(this.link());
  }

  protected async copy(): Promise<void> {
    const copied = await copyText(this.document.location.href);
    this.copied.set(copied);
    this.problem.set(copied ? null : 'No se pudo copiar. Vuelve a escanear el QR con la cámara.');
  }

  private async run(work: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.problem.set(null);
    try {
      await work();
      this.changed.emit();
    } catch (error) {
      this.problem.set(problemText(error));
    } finally {
      // Al decir que no, el navegador ya no vuelve a preguntar.
      this.phone.set(this.readPhone());
      this.busy.set(false);
    }
  }
}
