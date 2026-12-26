import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { APP_NAME } from 'shared';
import { API_URL } from '../api-base-url';
import { Home } from './home';

describe('Home', () => {
  let fixture: ComponentFixture<Home>;
  let http: HttpTestingController;

  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  const button = () => (fixture.nativeElement as HTMLElement).querySelector('button');
  const request = () => http.expectOne('https://api.ejemplo.test/health');

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClientTesting(),
        { provide: API_URL, useValue: 'https://api.ejemplo.test' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
  });

  it('muestra el nombre y avisa que está conectando', () => {
    expect(text()).toContain(APP_NAME);
    expect(text()).toContain('Conectando…');
    request();
  });

  it('dice Conectado cuando la API responde', async () => {
    request().flush({ status: 'ok' });
    await fixture.whenStable();

    expect(text()).toContain('Conectado');
    expect(button()).toBeNull();
  });

  it('sin conexión dice qué hacer y permite reintentar', async () => {
    request().error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(text()).toContain('Revisa tu internet e intenta de nuevo.');

    button()?.click();
    fixture.detectChanges();
    request().flush({ status: 'ok' });
    await fixture.whenStable();

    expect(text()).toContain('Conectado');
  });
});
