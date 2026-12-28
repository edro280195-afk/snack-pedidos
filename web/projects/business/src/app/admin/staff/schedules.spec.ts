import { AttendanceWeek, ShiftWeek } from '../../api/types';
import { TestBed } from '@angular/core/testing';
import { AppHost, device, manager, me, person } from '../../testing/app-host';
import { Notices } from '../../ui/notices';

const OWNER = me({ person: person() });
const MANAGER = me({ person: manager() });
const ANA = { id: 'ana', name: 'Ana', color: 'elote', active: true };
const BETO = { id: 'beto', name: 'Beto', color: 'agua', active: true };
const CARO = { id: 'caro', name: 'Caro', color: 'fresa', active: false };

const WEEK: ShiftWeek = {
  week: '2026-12-21',
  today: '2026-12-26',
  canCopy: true,
  people: [ANA, BETO, CARO],
  shifts: [
    {
      id: 'turno-1',
      staffMemberId: 'beto',
      date: '2026-12-25',
      startsAt: '17:00',
      endsAt: '01:00',
      minutes: 480,
    },
    {
      id: 'turno-2',
      staffMemberId: 'beto',
      date: '2026-12-26',
      startsAt: '17:00',
      endsAt: '23:30',
      minutes: 390,
    },
  ],
};

const read = (app: AppHost): string => app.text.replace(/\s+/g, ' ');

async function submit(app: AppHost): Promise<void> {
  app.page.querySelector<HTMLFormElement>('dialog form')?.requestSubmit();
  await app.settle();
}

describe('Turnos', () => {
  const PATH = '/api/admin/shifts';

  async function open(current = MANAGER, week = WEEK): Promise<AppHost> {
    const app = await AppHost.open('/administrar/personal/turnos', current);
    await app.answer('GET', PATH, week);
    return app;
  }

  it('muestra quién trabaja cada día y cuántas horas le tocan', async () => {
    const app = await open();
    const days = Array.from(app.page.querySelectorAll('.day'), (day) =>
      day.textContent.replace(/\s+/g, ' ').trim(),
    );

    expect(read(app)).toContain('21 al 27 dic');
    expect(days[4]).toContain('Beto 5:00 p.m. a 1:00 a.m.');
    expect(days[5]).toContain('26 dic · Hoy');
    expect(days[6]).toContain('Nadie');
    expect(read(app)).toContain('Beto: 14 h 30 min');
  });

  it('anota el mismo turno en varios días, con las horas del último', async () => {
    const app = await open();
    await app.click('Agregar turno');
    expect(app.page.querySelector('dialog')?.textContent).not.toContain('Caro');
    await app.click('Ana');
    await app.click('Lun');
    await app.click('Mié');
    await app.click('Mar');
    await app.click('Mar');
    expect(read(app)).toContain('6 h 30 min');
    await app.write('Sale', '01:30');
    expect(read(app)).toContain('8 h 30 min, termina al día siguiente');
    await submit(app);

    const sent = await app.answer('POST', PATH);
    await app.answer('GET', PATH, WEEK);

    expect(sent).toEqual({
      staffMemberId: 'ana',
      dates: ['2026-12-21', '2026-12-23'],
      startsAt: '17:00',
      endsAt: '01:30',
    });
    expect(app.page.querySelector('dialog')).toBeNull();
  });

  it('desde un día, ese día ya viene elegido', async () => {
    const app = await open();
    app.page
      .querySelector<HTMLButtonElement>('[aria-label="Agregar turno: Miércoles 23 dic"]')
      ?.click();
    await app.settle();
    await app.click('Ana');
    await submit(app);

    expect(await app.answer('POST', PATH)).toMatchObject({ dates: ['2026-12-23'] });
    await app.answer('GET', PATH, WEEK);
  });

  it('un turno se cambia de día o se quita', async () => {
    const app = await open();
    await app.click('Beto');
    await app.click('Dom');
    await submit(app);
    const sent = await app.answer('PUT', `${PATH}/turno-1`);
    await app.answer('GET', PATH, WEEK);
    expect(sent).toEqual({ date: '2026-12-27', startsAt: '17:00', endsAt: '01:00' });

    await app.click('Beto');
    await app.click('Quitar turno');
    await app.answer('DELETE', `${PATH}/turno-1`);
    await app.answer('GET', PATH, { ...WEEK, shifts: [] });
    expect(read(app)).toContain('Aún no hay turnos en esta semana');
  });

  it('si se encima con otro, lo dice y no cierra la hoja', async () => {
    const app = await open();
    await app.click('Beto');
    await submit(app);
    await app.reject('PUT', `${PATH}/turno-1`, 409, 'overlap', 'Se encima con otro turno');

    expect(app.page.querySelector('dialog')?.textContent).toContain('Se encima con otro turno');
  });

  it('copia la semana anterior y avisa lo que no se copió', async () => {
    const app = await open(MANAGER, { ...WEEK, shifts: [] });
    await app.click('Copiar la semana anterior');
    const sent = await app.answer('POST', `${PATH}/copy`, { copied: 1, skipped: 2 });
    await app.answer('GET', PATH, WEEK);

    expect(sent).toEqual({ week: '2026-12-21' });
    expect(TestBed.inject(Notices).notice()?.message).toBe(
      '1 turno copiado. 2 no: ya había otro o ya no trabaja aquí',
    );
  });

  it('pasa de semana y las asistencias abren en la misma', async () => {
    const app = await open();
    await app.click('Siguiente');
    await app.answer('GET', `${PATH}?week=2026-12-28`, {
      ...WEEK,
      week: '2026-12-28',
      shifts: [],
    });
    expect(read(app)).toContain('28 dic al 3 ene');

    await app.click('Asistencias');
    await app.answer('GET', '/api/admin/attendance?week=2026-12-28', {
      week: '2026-12-28',
      today: '2026-12-26',
      people: [],
    });
    expect(app.path).toBe('/administrar/personal/asistencias?semana=2026-12-28');
  });
});

describe('Asistencias', () => {
  const PATH = '/api/admin/attendance';
  const PAGE: AttendanceWeek = {
    week: '2026-12-21',
    today: '2026-12-26',
    people: [
      { ...ANA, workedMinutes: 0, scheduledMinutes: 0, entries: [] },
      {
        ...BETO,
        workedMinutes: 510,
        scheduledMinutes: 870,
        entries: [
          {
            id: 'a1',
            date: '2026-12-24',
            checkInAt: '2026-12-24T23:02:41Z',
            checkOutAt: '2026-12-25T07:32:10Z',
            state: 'done',
            minutes: 510,
            unconfirmed: false,
            corrections: [
              {
                kind: 'changed',
                by: 'Ana',
                at: '2026-12-26T16:05:00Z',
                previousCheckInAt: '2026-12-24T23:30:00Z',
                previousCheckOutAt: null,
              },
            ],
          },
          {
            id: 'a2',
            date: '2026-12-25',
            checkInAt: '2026-12-25T23:00:00Z',
            checkOutAt: null,
            state: 'missing_check_out',
            minutes: null,
            unconfirmed: true,
            corrections: [],
          },
        ],
      },
    ],
  };

  async function open(current = OWNER): Promise<AppHost> {
    const app = await AppHost.open('/administrar/personal/asistencias', current);
    await app.answer('GET', PATH, PAGE);
    return app;
  }

  it('suma las horas de cada quien y señala lo que hay que revisar', async () => {
    const app = await open();
    const [ana, beto] = Array.from(app.page.querySelectorAll('.person'), (row) =>
      row.textContent.replace(/\s+/g, ' '),
    );

    expect(ana).toContain('Sin horas');
    expect(beto).toMatch(/8 h 30 min ?Turnos: 14 h 30 min/);
    expect(beto).toContain('Jueves 24 dic 5:02 p.m. a 1:32 a.m.');
    expect(beto).toMatch(/Entró 5:00 p\.m\. ?Falta la salida ?Sin confirmar/);
  });

  it('el dueño corrige y ve lo que decía antes', async () => {
    const app = await open();
    await app.click('Jueves 24 dic');
    expect(read(app)).toContain('Ana la cambió · 26 dic, 10:05 a.m.');
    expect(read(app)).toContain('Antes: 24 dic, 5:30 p.m., sin salida');

    await app.write('Salió', '01:00');
    await submit(app);
    const sent = await app.answer('PUT', `${PATH}/a1`);
    await app.answer('GET', PATH, PAGE);

    expect(sent).toEqual({ date: '2026-12-24', checkIn: '17:02', checkOut: '01:00' });
    expect(app.page.querySelector('dialog')).toBeNull();
  });

  it('a una sin salida le falta la hora para poder guardar', async () => {
    const app = await open();
    await app.click('Viernes 25 dic');

    expect(app.control('Guardar')).toHaveProperty('disabled', true);
    await app.write('Salió', '23:00');
    expect(app.control('Guardar')).toHaveProperty('disabled', false);
  });

  it('agrega la que alguien olvidó y pregunta antes de quitar una', async () => {
    const app = await open();
    await app.click('Agregar asistencia');
    await app.click('Ana');
    await app.write('Entró', '17:00');
    await app.write('Salió', '23:00');
    await submit(app);
    expect(await app.answer('POST', PATH)).toEqual({
      staffMemberId: 'ana',
      date: '2026-12-26',
      checkIn: '17:00',
      checkOut: '23:00',
    });
    await app.answer('GET', PATH, PAGE);

    await app.click('Jueves 24 dic');
    await app.click('Quitar esta asistencia');
    app.http.expectNone({ method: 'DELETE' });
    await app.click('Sí, quitar');
    await app.answer('DELETE', `${PATH}/a1`);
  });

  it('el encargado las ve sin poder corregirlas', async () => {
    const app = await open(MANAGER);
    expect(read(app)).not.toContain('Agregar asistencia');
    await app.click('Jueves 24 dic');

    expect(app.page.querySelector('dialog form')).toBeNull();
    expect(read(app)).toContain('Ana la cambió');
    expect(read(app)).not.toContain('Corregir con contraseña');
  });

  it('con PIN, al dueño se le pide su contraseña para corregir', async () => {
    const app = await open(
      me({ device: device('admin'), person: person({ signedInWith: 'pin' }) }),
    );
    await app.click('Jueves 24 dic');

    expect(app.control('Corregir con contraseña').getAttribute('href')).toBe(
      '/entrar?para=%2Fadministrar%2Fpersonal%2Fasistencias',
    );
  });

  it('al encargado, Personal le abre en los turnos', async () => {
    const app = await AppHost.open('/administrar/personal', MANAGER);
    await app.answer('GET', '/api/admin/shifts', WEEK);

    expect(app.path).toBe('/administrar/personal/turnos');
    expect(read(app)).not.toContain('Personas');
  });
});
