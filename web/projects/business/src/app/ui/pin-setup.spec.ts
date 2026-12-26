import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PinSetup } from './pin-setup';

describe('Elegir PIN', () => {
  let fixture: ComponentFixture<PinSetup>;
  let chosen: string[];

  const page = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const press = (keys: string): void => {
    // Sin redibujar entre teclas: así llegan cuando alguien teclea muy rápido.
    for (const key of keys) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key }));
    }
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(PinSetup);
    chosen = [];
    fixture.componentInstance.chosen.subscribe((pin) => chosen.push(pin));
    fixture.detectChanges();
  });

  it('lo pide dos veces antes de guardarlo', () => {
    press('4826');
    fixture.detectChanges();
    expect(page().textContent).toContain('Repítelo');
    expect(chosen).toEqual([]);

    press('4826');
    expect(chosen).toEqual(['4826']);
  });

  it('funciona aunque se teclee muy rápido', () => {
    press('48264826');

    expect(chosen).toEqual(['4826']);
  });

  it('si no coinciden, empieza de nuevo', () => {
    press('48264827');
    fixture.detectChanges();

    expect(chosen).toEqual([]);
    expect(page().textContent).toContain('No coinciden. Empieza de nuevo.');
    expect(page().textContent).toContain('Elige 4 números');
    expect(page().querySelectorAll('.filled')).toHaveLength(0);
  });

  it('si el servidor lo rechaza, muestra por qué y vuelve a empezar', () => {
    press('12341234');
    fixture.componentRef.setInput('problem', 'Es muy fácil de adivinar.');
    fixture.detectChanges();
    fixture.detectChanges();

    expect(page().textContent).toContain('Es muy fácil de adivinar.');
    expect(page().textContent).toContain('Elige 4 números');
    expect(page().querySelectorAll('.filled')).toHaveLength(0);
  });

  it('se puede corregir un número', () => {
    press('49');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' }));
    press('826');
    press('4826');

    expect(chosen).toEqual(['4826']);
  });

  it('no roba las teclas de un campo de texto', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '4', bubbles: true }));
    fixture.detectChanges();
    input.remove();

    expect(page().querySelectorAll('.filled')).toHaveLength(0);
  });

  it('mientras guarda no acepta más números', () => {
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    press('4');
    fixture.detectChanges();

    expect(page().querySelectorAll('.filled')).toHaveLength(0);
  });
});
