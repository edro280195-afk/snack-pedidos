// Hace los sonidos con los que la tableta avisa dormida: las mismas notas que suenan con la app abierta.
// El del pedido que espera dura los 5 minutos de la espera, porque no todas las tabletas repiten un sonido corto.
// Solo se corre si cambian las notas de pickup-desk.ts. Necesita ffmpeg.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';

const RATE = 22_050;
const LOUDNESS = 0.85;
const RING = [
  { pitch: 784, at: 0, length: 0.16 },
  { pitch: 1047, at: 0.16, length: 0.16 },
  { pitch: 1319, at: 0.32, length: 0.16 },
  { pitch: 1047, at: 0.48, length: 0.4 },
];

/** Dos timbrazos seguidos y un silencio, para que se oiga sin desesperar. */
const CALL = [0, 1.1];
const CALL_SECONDS = 4;
const WAIT_SECONDS = 300;

function draw(seconds, startsAt) {
  const samples = new Float64Array(Math.round(RATE * seconds));
  for (const start of startsAt) {
    for (const { pitch, at, length } of RING) {
      const first = Math.round((start + at) * RATE);
      for (let index = 0; index < length * RATE; index++) {
        const time = index / RATE;
        const phase = (time * pitch) % 1;
        const triangle = 1 - 4 * Math.abs(phase - 0.5);
        // Entra y sale suave: cortado de golpe truena la bocina.
        const envelope = Math.min(time / 0.015, 1) * Math.pow(0.0001 / LOUDNESS, time / length);
        samples[first + index] += triangle * envelope * LOUDNESS;
      }
    }
  }

  return samples;
}

function save(name, samples) {
  const raw = Buffer.alloc(samples.length * 2);
  samples.forEach((value, index) => {
    raw.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32_767), index * 2);
  });

  const file = join(dirname(import.meta.dirname), 'android/app/src/main/res/raw', `${name}.ogg`);
  const input = ['-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0'];
  const output = ['-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'libvorbis', '-q:a', '3'];
  const { status, error, stderr } = spawnSync('ffmpeg', ['-y', ...input, ...output, file], {
    input: raw,
  });
  if (status !== 0) {
    throw new Error(`No se pudo guardar ${file}: ${error?.message ?? stderr}`);
  }

  console.log(`Listo: ${file}`);
}

const calls = Array.from({ length: WAIT_SECONDS / CALL_SECONDS }, (_, call) => call * CALL_SECONDS);
save(
  'pedido',
  draw(
    WAIT_SECONDS,
    calls.flatMap((start) => CALL.map((at) => start + at)),
  ),
);
save('sin_contestar', draw(2.5, CALL));
