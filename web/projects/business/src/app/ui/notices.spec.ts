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

  it('se quita solo a los 8 segundos', () => {
    const notices = TestBed.inject(Notices);
    notices.showUndoable('Elote quitado', () => undefined);

    vi.advanceTimersByTime(8_000);

    expect(notices.notice()).toBeNull();
  });
});
