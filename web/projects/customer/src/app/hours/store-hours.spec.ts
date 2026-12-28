import { CustomerHost } from '../testing/customer-host';

const DAY = 86_400_000;
const dateIn = (days: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Matamoros' }).format(
    Date.now() + days * DAY,
  );

const HOURS = {
  timezone: 'America/Matamoros',
  upcoming: [
    {
      opensAt: new Date(Date.now() - 3_600_000).toISOString(),
      closesAt: new Date(Date.now() + 3_600_000).toISOString(),
    },
  ],
  days: Array.from({ length: 7 }, (_, index) => ({
    date: dateIn(index),
    ranges: index === 1 ? [] : [{ opensAt: '17:00', closesAt: '01:00' }],
  })),
};

describe('Horario de la tienda', () => {
  const read = (host: CustomerHost): string[] =>
    [...host.element.querySelectorAll('app-store-hours dl div')].map((row) =>
      row.textContent.replace(/\s+/g, ' ').trim(),
    );

  it('dice hasta qué hora está abierto y muestra los días que siguen', async () => {
    const host = await CustomerHost.open('/elotes-luna/p/enlace-12', (it) => {
      it.answers.set('GET /elotes-luna/hours', { status: 200, body: HOURS });
    });

    expect(host.element.querySelector('app-store-hours summary')?.textContent).toContain(
      'Abierto hasta la',
    );
    const days = read(host);
    expect(days).toHaveLength(7);
    expect(days[0]).toMatch(/^Hoy ?5:00 p\.m\. a 1:00 a\.m\.$/);
    expect(days[1]).toContain('No abre');
    expect(host.callsTo('GET', '/hours')).toHaveLength(1);
  });

  it('si la tienda no puso su horario, no muestra nada', async () => {
    const host = await CustomerHost.open('/elotes-luna/p/enlace-12');
    expect(host.element.querySelector('app-store-hours')?.children).toHaveLength(0);
  });

  it('si falla, el pedido se ve igual', async () => {
    const host = await CustomerHost.open('/elotes-luna/p/enlace-12', (it) => {
      it.answers.set('GET /elotes-luna/hours', { status: 500, body: null });
    });
    expect(host.element.querySelector('app-store-hours')?.children).toHaveLength(0);
    expect(host.text).toContain('Pedido 12');
  });

  it('también se ve sin ningún pedido', async () => {
    const host = await CustomerHost.open('/elotes-luna', (it) => {
      it.answers.set('GET /elotes-luna/latest', { status: 404, body: null });
      it.answers.set('GET /elotes-luna/hours', { status: 200, body: HOURS });
    });

    // Primero se busca el último pedido; el horario se pide cuando ya se sabe que no hay.
    await host.settle();
    expect(host.text).toContain('Abierto hasta la');
  });
});
