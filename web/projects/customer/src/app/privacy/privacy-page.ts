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
          Tu pedido y el nombre que diste, en el mostrador o en la app. Si ordenas desde la app o
          pides que te avisemos, también un número al azar que reconoce a este celular en esa
          tienda. No pedimos tu correo.
        </p>
        <p>
          Tu teléfono, solo si ordenas desde la app: la tienda lo usa para confirmar tu pedido. Se
          borra cuando cierra su día, o a más tardar en tres días. Después solo queda una huella que
          no se puede leer: sirve para saber que ya habías comprado ahí.
        </p>
        <p>
          Si no pasas por un pedido o era una broma, la tienda puede dejar de recibir los tuyos.
          Para eso guarda hasta un año el nombre que diste y esa huella.
        </p>
      </section>
      <section>
        <h2>Tu ubicación</h2>
        <p>
          Solo si tocas "Usar mi ubicación". Se usa en tu celular para medir qué tienda te queda más
          cerca. A nosotros nos llega redondeada a un kilómetro, sin el punto exacto, y no se
          guarda.
        </p>
        <p>
          Si prefieres, escribe tu dirección. La buscamos en Photon, un buscador de mapas libres,
          sin decirle quién eres. Solo la recuerda tu celular.
        </p>
        <p>
          Las calles del mapa las manda OpenFreeMap. Al ver un mapa, sabe qué parte estás mirando,
          pero no quién eres ni qué pediste.
        </p>
      </section>
      <section>
        <h2>Quién te vende</h2>
        <p>
          Cada tienda prepara, cobra y entrega lo suyo. {{ appName }} solo le pasa tu pedido: el
          dinero nunca pasa por nosotros.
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
