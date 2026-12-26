import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Session } from '../session/session';
import { Sounds } from './sounds';
import { LOUDEST, Station } from './station';

/** El audio de un navegador que no deja sonar nada hasta el primer toque. */
class BlockedAudio extends EventTarget {
  static notes = 0;
  state: AudioContextState = 'suspended';
  readonly currentTime = 0;
  readonly destination = {};

  resume(): Promise<void> {
    this.state = 'running';
    this.dispatchEvent(new Event('statechange'));
    return Promise.resolve();
  }

  close(): Promise<void> {
    return Promise.resolve();
  }

  createOscillator(): unknown {
    BlockedAudio.notes++;
    const tone = { type: '', frequency: { value: 0 }, start: vi.fn(), stop: vi.fn() };
    return { ...tone, connect: (next: unknown) => next };
  }

  createGain(): unknown {
    const ramp = {
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    };
    return { gain: ramp, connect: vi.fn() };
  }
}

describe('Sonido de cocina', () => {
  let sounds: Sounds;
  let release: () => void;

  beforeEach(() => {
    localStorage.clear();
    BlockedAudio.notes = 0;
    vi.stubGlobal('AudioContext', BlockedAudio);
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
    expect(BlockedAudio.notes).toBe(0);

    document.body.click();
    expect(sounds.blocked()).toBe(false);
    sounds.play('order');
    expect(BlockedAudio.notes).toBeGreaterThan(0);
  });

  it('sin volumen no suena', () => {
    document.body.click();
    const station = TestBed.inject(Station);
    for (let level = LOUDEST; level > 0; level--) {
      station.softer();
    }

    sounds.play('order');
    expect(BlockedAudio.notes).toBe(0);
  });
});
