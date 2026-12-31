import { TestBed } from '@angular/core/testing';
import { MapCanvas } from './map';
import { OPEN_MAP } from './open-map';
import { FakeMap } from './testing/fake-map';

const HERE = { latitude: 26.07, longitude: -98.29 };

describe('Mapa', () => {
  async function open(map: FakeMap, inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [{ provide: OPEN_MAP, useValue: map.open }] });
    const fixture = TestBed.createComponent(MapCanvas);
    for (const [name, value] of Object.entries({ label: 'Mapa', center: HERE, ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }

    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve)); // Abrirse, o no poder, toma un momento más.
    await fixture.whenStable();
    return { fixture, page: fixture.nativeElement as HTMLElement };
  }

  it('dice de quién es el mapa y se cierra al salir', async () => {
    const map = new FakeMap();
    const { fixture, page } = await open(map);
    expect(page.querySelector('.credit')?.textContent).toContain('OpenStreetMap');
    expect(page.querySelectorAll('.zoom button')).toHaveLength(2);
    fixture.destroy();
    expect(map.closed).toBe(1);
  });

  it('el que solo se mira no trae botones y se anuncia como imagen', async () => {
    const { page } = await open(new FakeMap(), { still: true });
    expect(page.querySelector('.zoom')).toBeNull();
    expect(page.querySelector('[role=img]')?.getAttribute('aria-label')).toBe('Mapa');
  });

  it('va al lugar nuevo y cambia los pines sin volver a abrirse', async () => {
    const map = new FakeMap();
    const { fixture } = await open(map);
    expect(map.shown).toEqual([]);
    const there = { latitude: 20.96, longitude: -89.62 };
    fixture.componentRef.setInput('center', there);
    fixture.componentRef.setInput('pins', [{ ...there, id: 'luna', quiet: false }]);
    await fixture.whenStable();
    expect(map.shown).toEqual([{ center: there, zoom: 16 }]);
    expect(map.pins.map((pin) => pin.id)).toEqual(['luna']);
    expect(map.opened).toHaveLength(1);
  });

  it('si no se puede abrir, lo dice', async () => {
    const map = new FakeMap();
    map.works = false;
    const { page } = await open(map, { centerPin: true });
    expect(page.textContent).toContain('No se pudo abrir el mapa');
    expect(page.querySelector('.pin')).toBeNull();
  });
});
