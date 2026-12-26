export type PhotoWarning = 'dark' | 'blurry';

/** Brillo promedio del centro, de 0 a 255. Solo el centro: de noche el fondo sale negro aunque el antojo se vea bien. */
const DARK_BELOW = 45;

/** Qué tanto cambia un punto respecto a sus vecinos. Lo enfocado pasa de 14 aunque sea liso; lo movido baja de 5. */
const BLURRY_BELOW = 10;

/** Orilla que no cuenta para el brillo. */
const MARGIN = 0.2;

/**
 * Revisa una muestra de la foto en RGBA. Solo avisa: la persona decide si la usa. Por eso prefiere callar en los casos
 * dudosos.
 */
export function reviewPixels(pixels: Uint8ClampedArray, width: number): PhotoWarning | null {
  const height = pixels.length / 4 / width;
  const light = new Float32Array(width * height);
  for (let index = 0; index < light.length; index++) {
    const at = index * 4;
    light[index] =
      (pixels[at] ?? 0) * 0.299 + (pixels[at + 1] ?? 0) * 0.587 + (pixels[at + 2] ?? 0) * 0.114;
  }

  if (centerLight(light, width, height) < DARK_BELOW) {
    return 'dark';
  }

  return sharpness(light, width, height) < BLURRY_BELOW ? 'blurry' : null;
}

function centerLight(light: Float32Array, width: number, height: number): number {
  let total = 0;
  let count = 0;
  for (let y = Math.floor(height * MARGIN); y < height * (1 - MARGIN); y++) {
    for (let x = Math.floor(width * MARGIN); x < width * (1 - MARGIN); x++) {
      total += light[y * width + x] ?? 0;
      count++;
    }
  }

  return total / count;
}

/** Varianza del laplaciano: los bordes definidos la suben y lo borroso la deja cerca de cero. */
function sharpness(light: Float32Array, width: number, height: number): number {
  let sum = 0;
  let squares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const at = y * width + x;
      const edge =
        (light[at - 1] ?? 0) +
        (light[at + 1] ?? 0) +
        (light[at - width] ?? 0) +
        (light[at + width] ?? 0) -
        4 * (light[at] ?? 0);
      sum += edge;
      squares += edge * edge;
      count++;
    }
  }

  const mean = sum / count;
  return squares / count - mean * mean;
}
