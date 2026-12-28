import { vi } from 'vitest';

/** El audio de un navegador. Empieza bloqueado, hasta el primer toque, si la prueba lo pide. */
export class FakeAudio extends EventTarget {
  static notes = 0;
  static startsBlocked = false;
  state: AudioContextState = FakeAudio.startsBlocked ? 'suspended' : 'running';
  readonly currentTime = 0;
  readonly destination = {};

  static install({ blocked }: { readonly blocked: boolean }): void {
    FakeAudio.notes = 0;
    FakeAudio.startsBlocked = blocked;
    vi.stubGlobal('AudioContext', FakeAudio);
  }

  resume(): Promise<void> {
    this.state = 'running';
    this.dispatchEvent(new Event('statechange'));
    return Promise.resolve();
  }

  close(): Promise<void> {
    return Promise.resolve();
  }

  createOscillator(): unknown {
    FakeAudio.notes++;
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
