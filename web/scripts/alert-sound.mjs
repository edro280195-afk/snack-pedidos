// Hace el sonido con el que la tableta avisa dormida: las mismas notas que suenan con la app abierta, y luego un silencio.
// Android lo repite hasta que alguien contesta. Solo se corre si cambian las notas de pickup-desk.ts.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const RATE = 22_050;
const SECONDS = 4;
const LOUDNESS = 0.85;
const RING = [
  { pitch: 784, at: 0, length: 0.16 },
  { pitch: 1047, at: 0.16, length: 0.16 },
  { pitch: 1319, at: 0.32, length: 0.16 },
  { pitch: 1047, at: 0.48, length: 0.4 },
];
const RINGS_AT = [0, 1.1];

const samples = new Float64Array(RATE * SECONDS);
for (const start of RINGS_AT) {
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

const sound = Buffer.alloc(44 + samples.length * 2);
sound.write('RIFF', 0);
sound.writeUInt32LE(36 + samples.length * 2, 4);
sound.write('WAVEfmt ', 8);
sound.writeUInt32LE(16, 16);
sound.writeUInt16LE(1, 20);
sound.writeUInt16LE(1, 22);
sound.writeUInt32LE(RATE, 24);
sound.writeUInt32LE(RATE * 2, 28);
sound.writeUInt16LE(2, 32);
sound.writeUInt16LE(16, 34);
sound.write('data', 36);
sound.writeUInt32LE(samples.length * 2, 40);
samples.forEach((value, index) => {
  sound.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32_767), 44 + index * 2);
});

const file = join(dirname(import.meta.dirname), 'android/app/src/main/res/raw/pedido.wav');
writeFileSync(file, sound);
console.log(`Listo: ${file}`);
