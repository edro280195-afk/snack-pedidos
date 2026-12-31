import { readMapPoint } from './map-point';

describe('Punto en el mapa', () => {
  it.each([
    ['25.686614, -100.316113', 'las coordenadas que copia Google Maps'],
    ['(25.686614, -100.316113)', 'con paréntesis'],
    ['https://www.google.com/maps?q=25.686614,-100.316113', 'enlace con el punto'],
    ['https://www.google.com/maps/search/?api=1&query=25.686614%2C-100.316113', 'enlace escrito'],
    [
      'https://www.google.com/maps/place/Elotes/@25.6,-100.3,17z/data=!3m1!4b1!8m2!3d25.686614!4d-100.316113',
      'el pin gana a la vista',
    ],
    ['https://www.google.com/maps/@25.686614,-100.316113,17z', 'solo la vista'],
  ])('lee %s (%s)', (text) => {
    expect(readMapPoint(text)).toEqual({ latitude: 25.686614, longitude: -100.316113 });
  });

  it.each([
    '',
    'Hidalgo 120, Centro',
    'https://maps.app.goo.gl/abcd1234',
    '125.1, -100.3',
    '%E0%A4%A',
  ])('dice que no viene en "%s"', (text) => {
    expect(readMapPoint(text)).toBeNull();
  });
});
