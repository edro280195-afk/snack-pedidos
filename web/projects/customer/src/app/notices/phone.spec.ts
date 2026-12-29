import { BrowserFacts, NoticeWay, readPhone } from './phone';

const ANDROID =
  'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const IPAD =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';

const facts = (changes: Partial<BrowserFacts>): BrowserFacts => ({
  userAgent: ANDROID,
  touchPoints: 5,
  standalone: false,
  canPush: true,
  permission: 'default',
  ...changes,
});
const apple = { userAgent: IPHONE, canPush: false, permission: null };

describe('Cómo avisar a cada teléfono', () => {
  const cases: readonly (readonly [string, Partial<BrowserFacts>, NoticeWay])[] = [
    ['Android con Chrome', {}, 'ready'],
    ['el que dijo que no', { permission: 'denied' }, 'blocked'],
    ['un navegador sin avisos', { canPush: false, permission: null }, 'unsupported'],
    ['iPhone en Safari', apple, 'needs-home'],
    [
      'iPad, que se presenta como Mac',
      { userAgent: IPAD, canPush: false, permission: null },
      'needs-home',
    ],
    [
      'una Mac de verdad sin avisos',
      { userAgent: IPAD, touchPoints: 0, canPush: false, permission: null },
      'unsupported',
    ],
    [
      'iPhone con el icono en inicio',
      { userAgent: IPHONE, standalone: true, canPush: true },
      'ready',
    ],
    [
      'iPhone 16.3, que todavía no puede',
      {
        ...apple,
        userAgent: IPHONE.replace('OS 26_1', 'OS 16_3').replace('Version/26.1', 'Version/16.3'),
      },
      'unsupported',
    ],
    ['iPhone 16.4', { ...apple, userAgent: IPHONE.replace('OS 26_1', 'OS 16_4') }, 'needs-home'],
    [
      'dentro de Instagram',
      { ...apple, userAgent: `${IPHONE} Instagram 390.0.0.28.85` },
      'inside-app',
    ],
    [
      'dentro de Facebook',
      { userAgent: `${ANDROID} [FB_IAB/FB4A;FBAV/540.0.0.0;]`, canPush: false, permission: null },
      'inside-app',
    ],
  ];
  it.each(cases)('%s', (_, changes, way) => {
    expect(readPhone(facts(changes)).way).toBe(way);
  });

  it('solo en Android el aviso puede tardar con el celular guardado', () => {
    expect(readPhone(facts({})).delaysNotices).toBe(true);
    expect(readPhone(facts({ userAgent: IPHONE, standalone: true })).delaysNotices).toBe(false);
    expect(readPhone(facts({ userAgent: IPAD })).delaysNotices).toBe(false);
  });
});
