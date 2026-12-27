import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { OrderApi, OrderLink } from '../order/order-api';
import { Push } from './push';

const LINK: OrderLink = { business: 'elotes-luna', token: 'enlace-12' };
const KEY = 'AQID';
const OTHER_KEY = Uint8Array.from([9, 9, 9]).buffer;

describe('Permiso de avisos', () => {
  const subscribe = vi.fn();
  const unsubscribe = vi.fn();
  const register = vi.fn();
  const getSubscription = vi.fn();
  const api = { subscribe: vi.fn(), unsubscribe: vi.fn() };
  let permission: NotificationPermission;

  beforeEach(() => {
    vi.resetAllMocks();
    permission = 'granted';
    const pushManager = { subscribe, getSubscription };
    subscribe.mockResolvedValue({ toJSON: () => ({ endpoint: 'https://avisos.ejemplo.test/1' }) });
    getSubscription.mockResolvedValue(null);
    vi.stubGlobal('Notification', { requestPermission: () => Promise.resolve(permission) });
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator) as object, {
        serviceWorker: {
          register,
          ready: Promise.resolve({ pushManager }),
          getRegistration: () => Promise.resolve({ pushManager }),
        },
      }),
    );
    TestBed.configureTestingModule({ providers: [{ provide: OrderApi, useValue: api }] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('se limita a la dirección de la tienda y usa su llave', async () => {
    expect(await TestBed.inject(Push).turnOn(LINK, KEY)).toBe('on');

    expect(register).toHaveBeenCalledWith('/avisos.js', { scope: '/elotes-luna/' });
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: Uint8Array.from([1, 2, 3]),
    });
    expect(api.subscribe).toHaveBeenCalledWith(LINK, { endpoint: 'https://avisos.ejemplo.test/1' });
  });

  it('si la tienda cambió de llave, empieza de nuevo', async () => {
    getSubscription.mockResolvedValue({
      options: { applicationServerKey: OTHER_KEY },
      unsubscribe,
    });
    await TestBed.inject(Push).turnOn(LINK, KEY);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('si dice que no, no registra nada', async () => {
    permission = 'denied';
    expect(await TestBed.inject(Push).turnOn(LINK, KEY)).toBe('denied');
    expect(register).not.toHaveBeenCalled();
    expect(api.subscribe).not.toHaveBeenCalled();
  });

  it('al quitarlos avisa a la tienda y al navegador', async () => {
    getSubscription.mockResolvedValue({ unsubscribe });
    await TestBed.inject(Push).turnOff(LINK);
    expect(api.unsubscribe).toHaveBeenCalledWith(LINK);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
