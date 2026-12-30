import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Help } from './help';

async function create(): Promise<ComponentFixture<Help>> {
  const fixture = TestBed.createComponent(Help);
  fixture.componentRef.setInput('about', 'Precio');
  fixture.componentRef.setInput('text', 'Lo que paga el cliente.');
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  return fixture;
}

const element = (fixture: ComponentFixture<Help>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const bubble = (fixture: ComponentFixture<Help>): string | undefined =>
  element(fixture).querySelector('.bubble')?.textContent;

async function press(fixture: ComponentFixture<Help>): Promise<void> {
  element(fixture).querySelector('button')?.click();
  await fixture.whenStable();
}

async function move(fixture: ComponentFixture<Help>, type: string, pointer: string): Promise<void> {
  const event = Object.assign(new Event(type), { pointerType: pointer });
  element(fixture).dispatchEvent(event);
  await fixture.whenStable();
}

describe('Ayuda', () => {
  it('un toque la abre y otro la cierra', async () => {
    const fixture = await create();
    const button = element(fixture).querySelector('button');
    expect(button?.getAttribute('aria-label')).toBe('Ayuda: Precio');
    expect(bubble(fixture)).toBe('');

    await press(fixture);
    expect(bubble(fixture)).toBe('Lo que paga el cliente.');
    expect(button?.getAttribute('aria-expanded')).toBe('true');

    await press(fixture);
    expect(bubble(fixture)).toBe('');
  });

  it('con el cursor se asoma, y con un clic se queda', async () => {
    const fixture = await create();
    await move(fixture, 'pointerenter', 'mouse');
    expect(bubble(fixture)).toBe('Lo que paga el cliente.');
    await move(fixture, 'pointerleave', 'mouse');
    expect(bubble(fixture)).toBe('');

    await move(fixture, 'pointerenter', 'mouse');
    await press(fixture);
    await move(fixture, 'pointerleave', 'mouse');
    expect(bubble(fixture)).toBe('Lo que paga el cliente.');
  });

  it('pasar el dedo encima no la abre', async () => {
    const fixture = await create();
    await move(fixture, 'pointerenter', 'touch');
    expect(bubble(fixture)).toBe('');
  });

  it('tocar en otro lado la cierra', async () => {
    const fixture = await create();
    await press(fixture);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await fixture.whenStable();
    expect(bubble(fixture)).toBe('');
  });

  it('Escape cierra solo la ayuda y no la hoja donde está', async () => {
    const fixture = await create();
    const escape = (): KeyboardEvent =>
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

    await press(fixture);
    const first = escape();
    document.body.dispatchEvent(first);
    await fixture.whenStable();
    expect(bubble(fixture)).toBe('');
    expect(first.defaultPrevented).toBe(true);

    const second = escape();
    document.body.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
  });
});
