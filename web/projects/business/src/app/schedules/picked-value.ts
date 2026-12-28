import { Directive, effect, ElementRef, inject, model } from '@angular/core';

/**
 * Une un campo de fecha u hora con su valor. Mientras le falta una parte, el campo vale "": si se volviera a escribir ese
 * valor, borrar solo la hora borraría también los minutos.
 */
@Directive({
  selector: 'input[appPicked]',
  host: { '(input)': 'value.set(field.value)' },
})
export class PickedValue {
  readonly value = model.required<string>({ alias: 'appPicked' });
  protected readonly field = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  constructor() {
    effect(() => {
      const value = this.value();
      if (this.field.value !== value) {
        this.field.value = value;
      }
    });
  }
}
