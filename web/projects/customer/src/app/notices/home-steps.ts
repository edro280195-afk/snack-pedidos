import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Icon, IconName, Sheet } from 'shared';

interface Step {
  readonly icon: IconName;
  readonly before: string;
  readonly strong: string;
}

const ADD: readonly Step[] = [
  { icon: 'share', before: 'Toca', strong: 'Compartir' },
  { icon: 'add-to-home', before: 'Elige', strong: 'Agregar a inicio' },
];

/** Para qué se guarda la página en inicio: en iPhone es requisito de los avisos, o solo para tenerla a la mano. */
const PURPOSES = {
  notice: {
    heading: 'Recibe el aviso',
    intro: 'Son 3 pasos y es opcional.',
    steps: [...ADD, { icon: 'bell', before: 'Abre el icono nuevo y toca', strong: 'Avísame' }],
  },
  keep: {
    heading: 'Guárdala en tu celular',
    intro: 'Son 2 pasos.',
    steps: ADD,
  },
} as const satisfies Record<
  string,
  { readonly heading: string; readonly intro: string; readonly steps: readonly Step[] }
>;

/** Cómo agregar la página a inicio en iPhone. Nadie queda atorado aquí. */
@Component({
  selector: 'app-home-steps',
  imports: [Icon, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    p {
      margin-bottom: 20px;
      font-size: 18px;
    }

    ol {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: grid;
      grid-template-columns: 64px 1fr;
      gap: 16px;
      align-items: center;
      font-size: 19px;
      line-height: 1.3;
    }

    .drawing {
      display: grid;
      place-items: center;
      height: 64px;
      border-radius: var(--radius-m);
      background: var(--agua-suave);
      color: var(--azul);
    }
  `,
  template: `
    <al-sheet [heading]="guide().heading" (closed)="closed.emit()">
      <p>{{ guide().intro }}</p>
      <ol>
        @for (step of guide().steps; track step.icon; let index = $index) {
          <li>
            <span class="drawing"><al-icon [name]="step.icon" [size]="34" /></span>
            <span
              >{{ index + 1 }}. {{ step.before }} <strong>{{ step.strong }}</strong></span
            >
          </li>
        }
      </ol>
      <div class="sheet-foot">
        <button type="button" class="button" (click)="closed.emit()">Prefiero ver la página</button>
      </div>
    </al-sheet>
  `,
})
export class HomeSteps {
  readonly purpose = input<keyof typeof PURPOSES>('notice');
  readonly closed = output();
  protected readonly guide = computed(() => PURPOSES[this.purpose()]);
}
