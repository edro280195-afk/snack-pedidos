import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PickedValue } from './picked-value';

@Component({
  imports: [PickedValue],
  template: '<input type="time" [(appPicked)]="time" />',
})
class Host {
  readonly time = signal('17:00');
}

describe('Campo de hora', () => {
  it('lee y escribe la hora, sin volver a escribir lo que ya dice', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const field = (fixture.nativeElement as HTMLElement).querySelector('input');
    if (field === null) {
      throw new Error('No hay campo');
    }

    expect(field.value).toBe('17:00');

    fixture.componentInstance.time.set('18:30');
    await fixture.whenStable();
    expect(field.value).toBe('18:30');

    // Al borrar solo la hora, el navegador deja el valor vacío y conserva los minutos a la vista.
    field.value = '';
    const writes = vi.spyOn(field, 'value', 'set');
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(fixture.componentInstance.time()).toBe('');
    expect(writes).not.toHaveBeenCalled();
  });
});
