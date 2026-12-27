import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { APP_NAME, Brand, Icon } from 'shared';

/** Breve y en palabras de todos los días: qué se guarda, para qué y cuánto tiempo. */
@Component({
  selector: 'app-privacy-page',
  imports: [Brand, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      min-height: 100dvh;
      background: var(--blanco);
    }

    main {
      display: grid;
      gap: 20px;
      max-width: 560px;
      margin: 0 auto;
      padding: calc(20px + env(safe-area-inset-top)) 20px calc(32px + env(safe-area-inset-bottom));
      font-size: 18px;
    }

    .button {
      justify-self: start;
    }

    h1 {
      font-size: 38px;
    }

    h2 {
      margin-bottom: 4px;
      font-size: 24px;
    }

    al-brand {
      margin-top: 12px;
    }
  `,
  template: `
    <main>
      <button type="button" class="button" (click)="location.back()">
        <al-icon name="back" [size]="22" /> Volver
      </button>
      <h1>Aviso de privacidad</h1>
      <section>
        <h2>Quién lo usa</h2>
        <p>
          La tienda donde compraste, para preparar y entregar tu pedido. {{ appName }} le da el
          servicio.
        </p>
      </section>
      <section>
        <h2>Qué se guarda</h2>
        <p>
          Tu pedido y el nombre que diste en el mostrador. Si pides que te avisemos, también un
          número al azar que reconoce a este teléfono en esa tienda. No pedimos tu correo, tu número
          ni tu ubicación.
        </p>
      </section>
      <section>
        <h2>Para qué no se usa</h2>
        <p>No mandamos promociones, no vendemos tus datos y ninguna tienda ve lo de otra.</p>
      </section>
      <section>
        <h2>Cuánto tiempo</h2>
        <p>
          Tu nombre se borra a los 90 días. El número de tu teléfono, 90 días después de tu última
          visita. Este enlace deja de abrir 12 horas después de la entrega.
        </p>
      </section>
      <section>
        <h2>Si quieres que se borre antes</h2>
        <p>Toca "Ya no avisarme" en tu pedido, o pídelo en la tienda.</p>
      </section>
      <al-brand />
    </main>
  `,
})
export class PrivacyPage {
  protected readonly location = inject(Location);
  protected readonly appName = APP_NAME;
}
