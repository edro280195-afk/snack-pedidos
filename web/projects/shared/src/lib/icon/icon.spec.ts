import { TestBed } from '@angular/core/testing';
import { Icon } from './icon';
import { ICONS, IconName } from './icons';

describe('Icon', () => {
  it.each(Object.keys(ICONS) as IconName[])('dibuja %s sin leerlo en voz alta', async (name) => {
    const fixture = TestBed.createComponent(Icon);
    fixture.componentRef.setInput('name', name);
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('path')?.getAttribute('d')).toMatch(/^M/);
    expect(host.getAttribute('aria-hidden')).toBe('true');
  });
});
