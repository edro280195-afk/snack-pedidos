import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';

describe('Página sin pedido', () => {
  const open = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    const harness = await RouterTestingHarness.create(url);
    return harness.routeNativeElement?.textContent;
  };

  it('en la entrada pide escanear el QR', async () => {
    expect(await open('/')).toContain('Escanea el QR de tu pedido');
  });

  it('con una dirección equivocada dice qué hacer', async () => {
    const text = await open('/algo/que/no/existe');

    expect(text).toContain('No encontramos esta página');
    expect(text).toContain('Escanea otra vez el QR de tu pedido.');
  });
});
