import { OpeningHours } from '../../api/types';
import { AppHost, manager, me } from '../../testing/app-host';

const PATH = '/api/admin/hours';
const HOURS: OpeningHours = {
  today: '2026-12-26',
  week: [
    { weekday: 5, opensAt: '17:00', closesAt: '01:00' },
    { weekday: 6, opensAt: '09:00', closesAt: '13:00' },
    { weekday: 6, opensAt: '17:00', closesAt: '01:00' },
  ],
  specialDays: [{ date: '2027-01-01', opensAt: null, closesAt: null }],
};

describe('Horario del negocio', () => {
  async function open(): Promise<AppHost> {
    const app = await AppHost.open('/administrar/horario', me({ person: manager() }));
    await app.answer('GET', PATH, HOURS);
    return app;
  }

  async function submit(app: AppHost): Promise<void> {
    app.page.querySelector<HTMLFormElement>('dialog form')?.requestSubmit();
    await app.settle();
  }

  it('muestra la semana de lunes a domingo y los días especiales', async () => {
    const app = await open();
    const rows = Array.from(app.page.querySelectorAll('.row'), (row) =>
      Array.from(row.querySelectorAll('strong, .main'), (part) =>
        part.textContent.replace(/\s+/g, ' ').trim(),
      ).join(' '),
    );

    expect(rows).toEqual([
      'Lunes No abre',
      'Martes No abre',
      'Miércoles No abre',
      'Jueves No abre',
      'Viernes 5:00 p.m. a 1:00 a.m.',
      'Sábado 9:00 a.m. a 1:00 p.m. y 5:00 p.m. a 1:00 a.m.',
      'Domingo No abre',
      'Viernes 1 ene No abre',
    ]);
  });

  it('pone el mismo horario en varios días sin tocar los demás', async () => {
    const app = await open();
    await app.click('Lunes');
    app.page.querySelector<HTMLInputElement>('input[name=opens]')?.click();
    await app.settle();
    expect(app.control('Guardar')).toHaveProperty('disabled', true);
    await app.write('Abre', '18:00');
    await app.write('Cierra', '00:00');
    expect(app.text).toContain('6 h, hasta la medianoche');
    await app.click('Sáb');
    await submit(app);

    const sent = await app.answer('PUT', `${PATH}/week`);
    await app.answer('GET', PATH, HOURS);

    expect(sent).toEqual({
      week: [
        { weekday: 5, opensAt: '17:00', closesAt: '01:00' },
        { weekday: 1, opensAt: '18:00', closesAt: '00:00' },
        { weekday: 6, opensAt: '18:00', closesAt: '00:00' },
      ],
    });
    expect(app.page.querySelector('dialog')).toBeNull();
  });

  it('un día puede tener dos horarios y se puede quitar uno', async () => {
    const app = await open();
    await app.click('Sábado');
    await app.click('Quitar este horario');
    expect(app.text).not.toContain('Quitar este horario');
    await app.click('Agregar otro horario');
    expect(app.page.querySelectorAll('app-time-range')).toHaveLength(2);
    expect(app.control('Guardar')).toHaveProperty('disabled', true);
  });

  it('un día especial no abre, o abre a otra hora', async () => {
    const app = await open();
    await app.click('Agregar día especial');
    await app.write('¿Qué día?', '2026-12-31');
    await submit(app);
    expect(await app.answer('PUT', `${PATH}/special-days/2026-12-31`)).toEqual({
      opensAt: null,
      closesAt: null,
    });
    await app.answer('GET', PATH, HOURS);

    await app.click('Viernes 1 ene');
    app.page.querySelectorAll<HTMLInputElement>('input[name=opens]')[1].click();
    await app.settle();
    await app.write('Abre', '12:00');
    await app.write('Cierra', '16:00');
    await submit(app);
    expect(await app.answer('PUT', `${PATH}/special-days/2027-01-01`)).toEqual({
      opensAt: '12:00',
      closesAt: '16:00',
    });
    await app.answer('GET', PATH, HOURS);

    await app.click('Viernes 1 ene');
    await app.click('Volver al horario normal');
    await app.answer('DELETE', `${PATH}/special-days/2027-01-01`);
  });
});
