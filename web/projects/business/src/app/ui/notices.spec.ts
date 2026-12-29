import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';
import { NoticeBar, Notices } from './notices';

describe('Avisos', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('"Deshacer" sigue ahí aunque ya se haya tocado otra cosa, y se usa una vez', () => {
    const fixture = TestBed.createComponent(NoticeBar);
    const notices = TestBed.inject(Notices);
    const undo = vi.fn();
    notices.showUndoable('Elote quitado', undo);
    fixture.detectChanges();

    document.body.click();
    vi.advanceTimersByTime(7_000);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector('button')?.click();

    expect(undo).toHaveBeenCalledOnce();
    expect(notices.notice()).toBeNull();
  });

  it('cada aviso sale encima de la hoja que esté abierta', () => {
    const toggle = vi.fn<(force: boolean) => boolean>();
    Reflect.set(HTMLElement.prototype, 'togglePopover', toggle);
    try {
      const fixture = TestBed.createComponent(NoticeBar);
      const notices = TestBed.inject(Notices);
      notices.show('Guardado');
      fixture.detectChanges();
      notices.warn('Algo no se guardó');
      fixture.detectChanges();

      // Se quita y se pone: así pasa encima de lo que se abrió entre un aviso y otro.
      expect(toggle.mock.calls).toEqual([[false], [true], [false], [true]]);
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'togglePopover');
    }
  });

  it('se quita solo a los 8 segundos', () => {
    const notices = TestBed.inject(Notices);
    notices.showUndoable('Elote quitado', () => undefined);

    vi.advanceTimersByTime(8_000);

    expect(notices.notice()).toBeNull();
  });
});
