import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Session } from '../session/session';
import { FakeAudio } from '../testing/fake-audio';
import { Sounds } from './sounds';
import { LOUDEST, Station } from './station';

describe('Sonido de cocina', () => {
  let sounds: Sounds;
  let release: () => void;

  beforeEach(() => {
    localStorage.clear();
    FakeAudio.install({ blocked: true });
    TestBed.configureTestingModule({
      providers: [
        { provide: Session, useValue: { device: signal({ id: 'cocina', role: 'kitchen' }) } },
      ],
    });
    sounds = TestBed.inject(Sounds);
    release = sounds.prepare();
  });

  afterEach(() => {
    release();
    vi.unstubAllGlobals();
  });

  it('está bloqueado hasta el primer toque', () => {
    expect(sounds.blocked()).toBe(true);
    sounds.play('order');
    expect(FakeAudio.notes).toBe(0);

    document.body.click();
    expect(sounds.blocked()).toBe(false);
    sounds.play('order');
    expect(FakeAudio.notes).toBeGreaterThan(0);
  });

  it('sin volumen no suena', () => {
    document.body.click();
    const station = TestBed.inject(Station);
    for (let level = LOUDEST; level > 0; level--) {
      station.softer();
    }

    sounds.play('order');
    expect(FakeAudio.notes).toBe(0);
  });
});
