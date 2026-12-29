import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, vi } from 'vitest';
import { Notices } from './notices';
import { ScreenLoader } from './screen-loader';

const FAILED = new TypeError('Failed to fetch dynamically imported module: /chunk.js');

describe('Una pantalla que no se pudo bajar', () => {
  const assign = vi.fn();

  beforeEach(() => {
    sessionStorage.clear();
    assign.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        // Solo lo que se usa de la página: recargar de verdad se llevaría la prueba.
        {
          provide: DOCUMENT,
          useFactory: () =>
            new Proxy(document, {
              get: (page, name) => {
                if (name === 'location') {
                  return {
                    assign,
                    reload: vi.fn(),
                    href: 'http://localhost/',
                    origin: 'http://localhost',
                  };
                }
                const value: unknown = Reflect.get(page, name, page);
                return typeof value === 'function' ? (value as () => unknown).bind(page) : value;
              },
            }),
        },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  const network = (works: boolean): void => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => (works ? Promise.resolve({ ok: true }) : Promise.reject(new TypeError('red')))),
    );
  };

  it('mientras baja la primera pantalla lo dice, y al abrirla se quita', async () => {
    const loader = TestBed.inject(ScreenLoader);
    expect(loader.opening()).toBe(true);

    await TestBed.inject(Router).navigateByUrl('/');

    expect(loader.opening()).toBe(false);
  });

  it('sin internet avisa y deja seguir en la que estaba', async () => {
    network(false);
    const loader = TestBed.inject(ScreenLoader);
    await TestBed.inject(Router).navigateByUrl('/');

    await loader.recover({ error: FAILED, url: '/cocina' });

    expect(TestBed.inject(Notices).notice()?.message).toContain('Revisa tu internet');
    expect(loader.blank()).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it('si no abrió ni la primera, lo dice en toda la pantalla', async () => {
    network(false);
    const loader = TestBed.inject(ScreenLoader);

    await loader.recover({ error: FAILED, url: '/cocina' });

    expect(loader.blank()).toBe(true);
  });

  it('con internet es que hay una versión nueva: recarga una vez, no sin parar', async () => {
    network(true);
    const loader = TestBed.inject(ScreenLoader);
    await TestBed.inject(Router).navigateByUrl('/');

    await loader.recover({ error: FAILED, url: '/cocina' });
    await loader.recover({ error: FAILED, url: '/cocina' });

    expect(assign).toHaveBeenCalledExactlyOnceWith('/cocina');
    expect(TestBed.inject(Notices).notice()).not.toBeNull();
  });

  it('otra falla no se confunde con la falta de internet', async () => {
    network(false);
    const loader = TestBed.inject(ScreenLoader);

    await loader.recover({ error: new Error('otra cosa'), url: '/cocina' });

    expect(loader.blank()).toBe(false);
    expect(TestBed.inject(Notices).notice()).toBeNull();
  });
});
