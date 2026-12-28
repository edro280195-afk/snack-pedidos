import { TestBed } from '@angular/core/testing';
import { Sheet } from './sheet';

describe('Hoja', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // El navegador de las pruebas no trae diálogos.
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
      this.open = true;
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function open(light: boolean) {
    const fixture = TestBed.createComponent(Sheet);
    fixture.componentRef.setInput('heading', 'Fresas con crema');
    fixture.componentRef.setInput('light', light);
    fixture.detectChanges();
    const dialog = (fixture.nativeElement as HTMLElement).querySelector('dialog');
    return { fixture, closedBy: () => dialog?.getAttribute('closedby') ?? null };
  }

  it('no se cierra con el segundo toque de un doble toque', () => {
    const { fixture, closedBy } = open(true);
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(closedBy()).toBeNull();
  });

  it('después se cierra al tocar fuera', () => {
    const { fixture, closedBy } = open(true);
    vi.advanceTimersByTime(600);
    fixture.detectChanges();
    expect(closedBy()).toBe('any');
  });

  it('nunca se cierra al tocar fuera donde se perdería lo escrito', () => {
    const { fixture, closedBy } = open(false);
    vi.advanceTimersByTime(600);
    fixture.detectChanges();
    expect(closedBy()).toBeNull();
  });
});
