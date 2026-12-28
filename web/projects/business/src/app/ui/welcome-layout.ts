import { ChangeDetectionStrategy, Component } from '@angular/core';
import { APP_NAME } from 'shared';

/** Entrada con el letrero de la marca. En celular el letrero se hace encabezado. */
@Component({
  selector: 'app-welcome-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './welcome-layout.css',
  template: `
    <aside>
      <p class="sign">{{ name }}</p>
      <p class="phrase">Tus pedidos, tu caja y tu cocina en orden.</p>
      <div class="art">
        @for (drawing of drawings; track drawing) {
          <img [src]="'arte/' + drawing + '-160.webp'" width="128" height="128" alt="" />
        }
      </div>
    </aside>
    <main><ng-content /></main>
  `,
})
export class WelcomeLayout {
  protected readonly name = APP_NAME;
  protected readonly drawings = ['tostitos', 'elote-en-vaso', 'chamoyada'];
}
