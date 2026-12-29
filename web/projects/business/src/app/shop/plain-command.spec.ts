import { Command } from 'shared';
import { sell } from '../testing/store-host';
import { withoutSigns } from './plain-command';

const command = (type: string, payload: object): Command =>
  ({ commandId: 'uno', staffMemberId: '@owner', occurredAt: 'hoy', type, payload }) as Command;

const sale = (customerName: string | null): Command =>
  command('order.create', { ...sell('a').payload, publicToken: 'x-Y_9', customerName });

describe('Textos sin signos', () => {
  it('quita los signos de lo escrito a mano y deja lo demás igual', () => {
    expect(withoutSigns(sale("Robert'); DROP TABLE pedidos;--"))).toEqual(
      sale('Robert DROP TABLE pedidos'),
    );
    expect(withoutSigns(sale('Niña María/José (2)'))).toEqual(sale('Niña María José 2'));
  });

  it('si no había signos no cambia nada', () => {
    const plain = sale('Señora de lentes');
    expect(withoutSigns(plain)).toBe(plain);
    expect(withoutSigns(sale(null))).toEqual(sale(null));
  });

  it('si solo había signos, el pedido va sin nombre y el motivo dice Otro', () => {
    expect(withoutSigns(sale('$$$'))).toEqual(sale(null));
    expect(withoutSigns(command('order.cancel', { orderId: 'a', reason: '../..' }))).toEqual(
      command('order.cancel', { orderId: 'a', reason: 'Otro' }),
    );
  });
});
