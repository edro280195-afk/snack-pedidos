import { TestBed } from '@angular/core/testing';
import { Person } from 'shared';
import { vi } from 'vitest';
import { MemorySafe } from '../testing/memory-safe';
import { person } from '../testing/people';
import { OfflineAccess } from './offline-access';
import { SafeStore } from './safe-store';

const ANA = person();

const inShop = (changes: Partial<Person> = {}): Person => ({
  id: ANA.id,
  name: ANA.name,
  color: ANA.color,
  role: ANA.role,
  hasPin: true,
  permissions: ANA.permissions,
  checkedInAt: null,
  accessStamp: 'sello-1',
  ...changes,
});

describe('Quién puede entrar sin internet', () => {
  let safe: MemorySafe;

  /** La app recién abierta, con lo que quedó guardado. */
  const open = (): OfflineAccess => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: SafeStore, useValue: safe }] });
    return TestBed.inject(OfflineAccess);
  };

  beforeEach(() => {
    safe = new MemorySafe();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reconoce el PIN de quien ya entró aquí, y nunca lo guarda', async () => {
    await open().remember(ANA, { pin: '7351' });
    const access = open();

    expect(access.people().map((one) => one.name)).toEqual(['Ana']);
    expect((await access.verify(ANA.id, { pin: '7351' })).id).toBe(ANA.id);
    await expect(access.verify(ANA.id, { pin: '7352' })).rejects.toThrow('PIN incorrecto');
    await expect(access.verify('otra', { pin: '7351' })).rejects.toThrow('Sin internet solo entra');
    await expect(access.verify(ANA.id, { password: 'elote' })).rejects.toThrow('Sin internet solo');
    expect(Array.from(safe.values.values()).join()).not.toContain('7351');
  });

  it('a la quinta falla se bloquea 15 minutos, aunque se reinicie la tableta', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T20:00:00Z') });
    await open().remember(ANA, { pin: '7351' });
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(open().verify(ANA.id, { pin: '0000' })).rejects.toThrow('PIN incorrecto');
    }

    await expect(open().verify(ANA.id, { pin: '7351' })).rejects.toThrow('Espera 15 min');
    vi.setSystemTime(new Date('2026-12-26T20:15:01Z'));
    expect((await open().verify(ANA.id, { pin: '7351' })).id).toBe(ANA.id);
  });

  it('deja de servir si cambió su PIN o ya no trabaja ahí', async () => {
    const access = open();
    await access.remember(ANA, { pin: '7351' });
    await access.review([inShop()]);
    expect(access.people()).toHaveLength(1);

    await access.review([inShop({ accessStamp: 'sello-2' })]);
    expect(access.people()).toHaveLength(0);

    await access.remember(ANA, { pin: '7351' });
    await access.review([]);
    await expect(access.verify(ANA.id, { pin: '7351' })).rejects.toThrow('Sin internet solo entra');
    expect(safe.values.size).toBe(0);
  });

  it('deja de servir aunque el PIN cambie justo después de entrar', async () => {
    const access = open();
    await access.review([inShop()]);
    await access.remember(ANA, { pin: '7351' });
    await access.review([inShop({ accessStamp: 'sello-2' })]);
    expect(access.people()).toHaveLength(0);
  });

  it('entra con el nombre y los permisos que tiene ahora', async () => {
    const access = open();
    await access.remember(ANA, { pin: '7351' });
    await access.review([inShop({ name: 'Ana Luisa', permissions: ['sell'] })]);

    const entered = await open().verify(ANA.id, { pin: '7351' });
    expect([entered.name, entered.permissions]).toEqual(['Ana Luisa', ['sell']]);
  });

  it('con PIN y contraseña, cada uno vale por separado', async () => {
    const access = open();
    await access.review([inShop()]);
    await access.remember(ANA, { pin: '7351' });
    await access.review([inShop({ accessStamp: 'sello-2' })]);
    await access.remember(ANA, { password: 'elote con queso' });
    await access.review([inShop({ accessStamp: 'sello-2' })]);

    expect(access.people()).toHaveLength(0);
    expect((await access.verify(ANA.id, { password: 'elote con queso' })).id).toBe(ANA.id);
  });
});
