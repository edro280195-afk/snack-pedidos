import { vi } from 'vitest';

interface FakeCamera {
  width: number;
  height: number;
  /** Bytes que pesa cada intento de guardar, según la calidad. */
  size: (quality: number) => number;
  /** Falso en Safari. */
  webp: boolean;
  dark: boolean;
}

/** jsdom no sabe de imágenes. Aquí se decide qué "abre" y qué "guarda" el equipo. */
export function fakeCamera(changes: Partial<FakeCamera> = {}): FakeCamera {
  const camera: FakeCamera = {
    width: 4000,
    height: 3000,
    size: () => 200_000,
    webp: true,
    dark: false,
    ...changes,
  };
  vi.stubGlobal('createImageBitmap', (file: File) =>
    file.type.startsWith('image/')
      ? Promise.resolve({ width: camera.width, height: camera.height, close: () => undefined })
      : Promise.reject(new Error('no es una imagen')),
  );
  URL.createObjectURL = () => 'blob:foto';
  URL.revokeObjectURL = () => undefined;
  HTMLCanvasElement.prototype.getContext = (() => ({
    fillRect: () => undefined,
    drawImage: () => undefined,
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4).map((_, index) =>
        camera.dark ? 10 : Math.floor(index / 20) % 2 === 0 ? 80 : 200,
      ),
    }),
  })) as unknown as HTMLCanvasElement['getContext'];
  HTMLCanvasElement.prototype.toBlob = (done, type, quality) => {
    const real = type === 'image/webp' && !camera.webp ? 'image/png' : type;
    done(new Blob([new Uint8Array(camera.size(Number(quality)))], { type: real }));
  };
  return camera;
}

export const photoFile = (name = 'elote.jpg', type = 'image/jpeg'): File =>
  new File(['foto'], name, { type });
