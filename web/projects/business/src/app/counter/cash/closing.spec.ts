import { TestBed } from '@angular/core/testing';
import { ShopHost } from '../../testing/shop-host';
import { EXAMPLE_SHOP, PIN } from '../../testing/fake-shop';

/** Abre con $500 y llega al resultado del corte con lo que se diga que hay. */
async function reachResult(host: ShopHost, hundreds: number): Promise<void> {
  await host.openDay(5);
  await host.tap('Caja', 'Hacer corte');
  await host.type(PIN);
  await host.count({ 100: hundreds });
  await host.tap('Seguir', 'Nadie pagó con tarjeta', 'Sí, $0');
}

describe('Corte de caja', () => {
  it('si no cuadra, se vuelve a contar una sola vez y desde cero', async () => {
    const host = await ShopHost.open();
    await reachResult(host, 4);
    expect(host.text).toContain('Faltan $100');
    expect(host.isDisabled('Seguir')).toBe(true);

    await host.tap('Contar otra vez');
    expect(host.text).toContain('Cuenta otra vez');
    await host.count({ 100: 5 });
    await host.tap('Seguir', 'Seguir', 'Seguir');
    expect(host.text).toContain('Cuadra exacto');
    await host.tap('Seguir', 'Cerrar el día');

    expect(host.text).toContain('Día cerrado');
    const close = host.shop.received.at(-1);
    expect(close?.type === 'day.close' && close.payload.counts).toEqual([
      { denomination: 100, quantity: 4, attempt: 1 },
      { denomination: 100, quantity: 5, attempt: 2 },
    ]);
  });

  it('en tableta se escribe cuántos hay y se pasa al que sigue', async () => {
    const host = await ShopHost.open();
    await host.openDay(5);
    await host.tap('Caja', 'Hacer corte');
    await host.type(PIN);
    expect(host.text).toContain('¿Cuántos de $1,000?');
    await host.type('2');
    await host.tap('Siguiente');
    expect(host.text).toContain('¿Cuántos de $500?');
    await host.type('2');
    expect(host.text).toContain('$3,000');

    await host.count({ 100: 1 });
    expect(host.text).toContain('¿Cuántos de $100?');
    await host.type('4');
    expect(host.text).toContain('$3,400');
  });

  it('un dedazo se corrige regresando, hasta antes de ver el resultado', async () => {
    const host = await ShopHost.open();
    await host.openDay(5);
    await host.tap('Caja', 'Hacer corte');
    await host.type(PIN);
    await host.count({ 100: 4 });
    expect(host.text).not.toContain('Atrás');
    await host.tap('Seguir', 'Atrás');
    await host.count({ 100: 1 });
    await host.tap('Seguir', 'Nadie pagó con tarjeta', 'Sí, $0');
    expect(host.text).toContain('Cuadra exacto');
    expect(host.text).not.toContain('Atrás');
    await host.tap('Seguir', 'Cerrar el día');

    const close = host.shop.received.at(-1);
    expect(close?.type === 'day.close' && close.payload.counts).toEqual([
      { denomination: 100, quantity: 5, attempt: 1 },
    ]);
  });

  it('una diferencia pide motivo y queda guardado', async () => {
    const host = await ShopHost.open();
    await reachResult(host, 6);
    expect(host.text).toContain('Sobran $100');
    await host.tap('Contar otra vez');
    await host.count({ 100: 6 });
    await host.tap('Seguir', 'Seguir', 'Seguir');
    expect(host.text).not.toContain('Contar otra vez');

    await host.tap('Di mal el cambio', 'Seguir', 'Cerrar el día');

    expect(host.shop.state.lastDay?.totals?.differenceReason).toBe('Di mal el cambio');
    expect(host.text).toContain('Motivo: Di mal el cambio');
  });

  it('quien no puede ver la diferencia solo sabe que algo no cuadra', async () => {
    const people = EXAMPLE_SHOP.people.map((one) => ({
      ...one,
      permissions: one.permissions.filter((permission) => permission !== 'see_difference'),
    }));
    const host = await ShopHost.open({ staffId: '@cashier', state: { people } });
    await reachResult(host, 4);

    expect(host.text).toContain('Algo no cuadra');
    expect(host.text).not.toContain('Faltan');
  });

  it('no deja más de lo que se contó', async () => {
    const host = await ShopHost.open();
    await reachResult(host, 5);
    await host.tap('Seguir');
    await host.type('600');

    expect(host.text).toContain('No puedes dejar más de lo que contaste');
    expect(host.isDisabled('Cerrar el día')).toBe(true);
  });

  it('sin permiso dice quién lo hace', async () => {
    const host = await ShopHost.open({ staffId: '@owner' });
    await host.openDay(1);
    const other = await openAs('@helper', host);

    expect(other.text).toContain('Pídelo a Ana, Luis o Caro');
  });
});

/** Otra persona, con el mismo día ya abierto. */
async function openAs(staffId: string, before: ShopHost): Promise<ShopHost> {
  TestBed.resetTestingModule();
  return ShopHost.open({ staffId, state: before.shop.state, path: '/mostrador/corte' });
}
