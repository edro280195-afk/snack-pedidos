import { afterNextRender, DestroyRef, ElementRef, inject, Signal, signal } from '@angular/core';

/** Poco antes de que se vea, para que ya esté cuando lleguen. */
const AHEAD = '300px';

/** Verdadero desde que alguien baja hasta ahí. Sirve para no bajar lo que pesa si nadie lo va a ver. */
export function whenSeen(): Signal<boolean> {
  const seen = signal(false);
  const element = inject<ElementRef<HTMLElement>>(ElementRef);
  const destroyed = inject(DestroyRef);
  afterNextRender(() => {
    if (!('IntersectionObserver' in window)) {
      seen.set(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) {
          seen.set(true);
          observer.disconnect();
        }
      },
      { rootMargin: AHEAD },
    );
    observer.observe(element.nativeElement);
    destroyed.onDestroy(() => {
      observer.disconnect();
    });
  });
  return seen;
}
