import { TestBed } from '@angular/core/testing';
import drawings from '../../../../../../rules/drawings.json';
import { DRAWINGS } from './drawings';
import { ProductPhoto } from './product-photo';

function show(
  photoId: string | null,
  name = 'Especial de la casa',
): { image: () => HTMLImageElement; render: () => void } {
  const fixture = TestBed.createComponent(ProductPhoto);
  fixture.componentRef.setInput('photosUrl', 'https://img.ejemplo.test/b/luna');
  fixture.componentRef.setInput('photoId', photoId);
  fixture.componentRef.setInput('name', name);
  fixture.componentRef.setInput('drawing', 'nachos');
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  return {
    image: () => page.getElementsByTagName('img')[0],
    render: () => {
      fixture.detectChanges();
    },
  };
}

describe('Foto de producto', () => {
  it('los dibujos son los mismos que acepta la API', () => {
    expect(Object.keys(DRAWINGS)).toEqual(drawings);
  });

  it('baja la medida que hace falta', () => {
    const { image } = show('foto-1');

    expect(image().getAttribute('src')).toBe('https://img.ejemplo.test/b/luna/foto-1-320.webp');
    expect(image().getAttribute('srcset')).toContain(
      'https://img.ejemplo.test/b/luna/foto-1-640.webp 640w',
    );
  });

  it('sin foto muestra el dibujo de su nombre, o el de su categoría', () => {
    expect(show(null, 'Tostielote').image().getAttribute('src')).toBe('arte/tostielote-480.webp');
    expect(show(null).image().getAttribute('src')).toBe('arte/nachos-480.webp');
  });

  it('si la foto no carga, nunca queda un hueco', () => {
    const { image, render } = show('foto-1');

    image().dispatchEvent(new Event('error'));
    render();

    expect(image().getAttribute('src')).toBe('arte/nachos-480.webp');
  });
});
