import { afterEach, beforeEach, vi } from 'vitest';

/** Las pruebas corren en una pantalla ancha, como la tableta acostada. Con esto, en un celular. */
export function useNarrowScreen(): void {
  beforeEach(() => {
    vi.spyOn(window, 'matchMedia').mockImplementation((media) =>
      Object.assign(new EventTarget(), {
        media,
        matches: false,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
}
