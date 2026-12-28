import { TestBed } from '@angular/core/testing';
import { Me } from '../api/types';
import { AppHost, cashier, device, manager, me, NOBODY, person } from '../testing/app-host';
import { Television } from '../tv/television';

const temporary = me({ person: person({ mustChangePassword: true }) });
const ownerWithPin = me({ device: device('counter'), person: person({ signedInWith: 'pin' }) });
const ownerWithPassword = me({ person: person() });
const managerWithPin = me({
  device: device('counter'),
  person: manager({ signedInWith: 'pin' }),
});
const cashierInside = me({ device: device('counter'), person: cashier() });
const cashierInKitchen = me({
  device: device('kitchen'),
  person: cashier({ permissions: ['sell', 'prepare'] }),
});
const strangerInKitchen = me({ device: device('kitchen'), person: cashier({ permissions: [] }) });
const cookAtCounter = me({
  device: device('counter'),
  person: cashier({ role: 'kitchen', permissions: ['prepare'] }),
});
const counter = me({ device: device('counter') });
const tv = me({ device: device('tv') });

describe('A dónde llega cada quien', () => {
  const cases: readonly (readonly [string, string, Me, string])[] = [
    ['sin sesión, el inicio lleva a entrar', '/', NOBODY, '/entrar'],
    ['sin sesión no se administra', '/administrar/personal', NOBODY, '/entrar'],
    ['con contraseña temporal solo se puede crear otra', '/', temporary, '/cambiar-contrasena'],
    ['ni siquiera por administrar', '/administrar/ajustes', temporary, '/cambiar-contrasena'],
    ['quien ya entró no vuelve a entrar', '/entrar', ownerWithPassword, '/'],
    ['quien ya cambió su contraseña no la repite', '/cambiar-contrasena', ownerWithPassword, '/'],
    ['una tableta en reposo pregunta quién eres', '/', counter, '/quien'],
    ['en una tableta también se entra con usuario', '/entrar', counter, '/entrar'],
    ['caja no administra', '/administrar/personal', cashierInside, '/mostrador'],
    ['caja no vincula equipos', '/vincular', cashierInside, '/mostrador'],
    ['quien vende puede ir al inicio', '/', cashierInside, '/'],
    ['quien vende abre el mostrador', '/mostrador', cashierInside, '/mostrador'],
    ['fuera de un mostrador no se vende', '/mostrador/caja', cashierInKitchen, '/cocina'],
    ['cocina no vende aunque esté en el mostrador', '/mostrador', cookAtCounter, '/'],
    ['en la tableta de cocina se prepara', '/cocina', cashierInKitchen, '/cocina'],
    ['desde el mostrador no se abre cocina', '/cocina', cashierInside, '/mostrador'],
    ['quien no prepara no entra a cocina', '/cocina', strangerInKitchen, '/'],
    ['sin elegir quién eres no se vende', '/mostrador', counter, '/quien'],
    [
      'el dueño con PIN pone su contraseña para administrar',
      '/administrar/personal',
      ownerWithPin,
      '/entrar?para=%2Fadministrar%2Fpersonal',
    ],
    [
      'al dueño le basta su PIN para lo de todos los días',
      '/administrar',
      ownerWithPin,
      '/administrar/menu',
    ],
    ['al encargado también', '/administrar', managerWithPin, '/administrar/menu'],
    [
      'del personal, al encargado le tocan los turnos',
      '/administrar/personal',
      managerWithPin,
      '/administrar/personal/turnos',
    ],
    ['pero no los ajustes del negocio', '/administrar/ajustes', managerWithPin, '/mostrador'],
    ['caja no ve los cortes', '/administrar/cortes', cashierInside, '/mostrador'],
    ['una tele solo es una tele', '/', tv, '/tele'],
    ['ni para entrar', '/entrar', tv, '/tele'],
    ['quien tiene sesión no convierte su equipo en tele', '/tele', ownerWithPassword, '/'],
    ['una dirección que no existe lleva al inicio', '/no-existe', NOBODY, '/entrar'],
  ];

  it.each(cases)('%s', async (_, path, current, expected) => {
    const app = await AppHost.open(path, current);

    expect(app.path).toBe(expected);
  });

  it('la app instalada en una tele abre directo en su código, sin pedir contraseña', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: Television, useValue: { opensAlone: () => false } }],
    });
    const app = await AppHost.open('/', NOBODY);

    expect(app.path).toBe('/tele');
    expect(app.page.querySelector('input')).toBeNull();
  });
});
