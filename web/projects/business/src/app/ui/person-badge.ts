import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Círculo con la inicial y el color de la persona. */
@Component({
  selector: 'app-person-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.background]': 'background()',
    '[style.--size.px]': 'size()',
  },
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: var(--size);
      height: var(--size);
      border-radius: 50%;
      color: var(--tinta);
      font: 400 calc(var(--size) * 0.47) / 1 var(--font-display);
    }
  `,
  template: '{{ initial() }}',
})
export class PersonBadge {
  readonly name = input.required<string>();
  readonly color = input<string | null>(null);
  readonly size = input(60);

  protected readonly initial = computed(() =>
    this.name().trim().charAt(0).toLocaleUpperCase('es-MX'),
  );
  protected readonly background = computed(
    () => `var(--persona-${this.color() ?? 'agua'}, var(--agua))`,
  );
}
