import { HttpErrorResponse } from '@angular/common/http';
import { OFFLINE, readProblem } from './problem';

describe('readProblem', () => {
  it('muestra el texto que manda la API', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: { code: 'username_taken', title: 'Ese usuario ya existe' },
    });

    expect(readProblem(error)).toEqual({
      code: 'username_taken',
      message: 'Ese usuario ya existe',
    });
  });

  it('sin respuesta avisa que no hay internet', () => {
    expect(readProblem(new HttpErrorResponse({ status: 0 }))).toBe(OFFLINE);
  });

  it.each([null, 'texto suelto', { title: '' }, { title: 5 }])(
    'con una respuesta rara (%o) da un mensaje entendible',
    (body) => {
      const problem = readProblem(new HttpErrorResponse({ status: 502, error: body }));

      expect(problem).toEqual({ code: 'http_502', message: 'Algo falló. Intenta de nuevo.' });
    },
  );
});
