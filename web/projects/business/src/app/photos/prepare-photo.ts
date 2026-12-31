import { PhotoWarning, reviewPixels } from './review-pixels';

const MAX_ORIGINAL = 15 * 1024 * 1024;
const MIN_SIDE = 600;
const MAX_SIDE = 1200;
/** Un logo casi siempre llega chico: el de una red social mide 200. En la tele se ve de 120. */
const MIN_LOGO_SIDE = 160;
/** La portada va a lo ancho. Debajo de esta medida la API la rechaza y en una computadora se vería borrosa. */
const MIN_COVER_WIDTH = 1080;
const MAX_COVER_WIDTH = 1600;
const COVER_SHAPE = 16 / 9;
const MAX_READY = 400 * 1024;
const SAMPLE_SIDE = 400;
const QUALITIES = [0.82, 0.7, 0.55, 0.4] as const;

export interface PreparedPhoto {
  readonly file: Blob;
  readonly warning: PhotoWarning | null;
}

/** Lo que la persona debe leer cuando un archivo no se puede usar. */
export class PhotoProblem extends Error {}

/**
 * Endereza, recorta al centro en cuadro, reduce y comprime. Todo pasa en el equipo: de varios megas quedan menos de
 * 400 KB, y de paso se van la ubicación y los datos de la cámara.
 */
export async function preparePhoto(original: File): Promise<PreparedPhoto> {
  const picture = await open(original);
  try {
    const side = Math.min(picture.width, picture.height);
    if (side < MIN_SIDE) {
      throw new PhotoProblem('La foto es muy chica. Toma otra.');
    }

    const canvas = square(picture, side, Math.min(side, MAX_SIDE));
    return { file: await compress(canvas), warning: review(canvas) };
  } finally {
    picture.close();
  }
}

/** A un logo no se le corta nada: si no es cuadrado, se completa con blanco. */
export async function prepareLogo(original: File): Promise<Blob> {
  const picture = await open(original);
  try {
    const side = Math.max(picture.width, picture.height);
    if (side < MIN_LOGO_SIDE) {
      throw new PhotoProblem('El logo es muy chico. Elige otro.');
    }

    return await compress(square(picture, side, Math.min(Math.max(side, MIN_SIDE), MAX_SIDE)));
  } finally {
    picture.close();
  }
}

/** La franja de en medio, a lo ancho. También sirve una foto tomada con el celular parado. */
export async function prepareCover(original: File): Promise<Blob> {
  const picture = await open(original);
  try {
    const across = Math.floor(Math.min(picture.width, picture.height * COVER_SHAPE));
    if (across < MIN_COVER_WIDTH) {
      throw new PhotoProblem('La foto es muy chica. Toma otra.');
    }

    const width = Math.min(across, MAX_COVER_WIDTH);
    return await compress(
      crop(picture, [across, across / COVER_SHAPE], [width, Math.round(width / COVER_SHAPE)]),
    );
  } finally {
    picture.close();
  }
}

async function open(original: File): Promise<ImageBitmap> {
  if (original.size > MAX_ORIGINAL) {
    throw new PhotoProblem('La foto pesa más de 15 MB. Elige otra.');
  }

  try {
    return await createImageBitmap(original, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoProblem('No pudimos abrir ese archivo. Elige otra foto.');
  }
}

/** Un cuadro del centro. Si es más grande que la imagen, lo que sobra queda en blanco. */
const square = (
  picture: ImageBitmap | HTMLCanvasElement,
  side: number,
  size: number,
): HTMLCanvasElement => crop(picture, [side, side], [size, size]);

type Size = readonly [width: number, height: number];

/** Un pedazo del centro, llevado a la medida que se pide. */
function crop(picture: ImageBitmap | HTMLCanvasElement, from: Size, to: Size): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = to;
  const brush = canvas.getContext('2d');
  if (!brush) {
    throw new PhotoProblem('Este equipo no puede preparar fotos. Usa otro.');
  }

  // Una imagen transparente se vería negra en JPG.
  brush.fillStyle = '#fff';
  brush.fillRect(0, 0, ...to);
  brush.imageSmoothingQuality = 'high';
  brush.drawImage(
    picture,
    (picture.width - from[0]) / 2,
    (picture.height - from[1]) / 2,
    ...from,
    0,
    0,
    ...to,
  );
  return canvas;
}

function review(canvas: HTMLCanvasElement): PhotoWarning | null {
  const sample = square(canvas, canvas.width, SAMPLE_SIDE);
  const pixels = sample.getContext('2d')?.getImageData(0, 0, SAMPLE_SIDE, SAMPLE_SIDE).data;
  return pixels ? reviewPixels(pixels, SAMPLE_SIDE) : null;
}

async function compress(canvas: HTMLCanvasElement): Promise<Blob> {
  // Safari no sabe guardar en WebP: entrega otra cosa sin avisar. Ahí se usa JPG.
  const [first] = QUALITIES;
  const webp = await encode(canvas, 'image/webp', first);
  const type = webp?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  let smallest: Blob | null = type === 'image/webp' ? webp : null;
  for (const quality of QUALITIES) {
    if (smallest && smallest.size <= MAX_READY) {
      break;
    }

    smallest = await encode(canvas, type, quality);
  }

  if (!smallest) {
    throw new PhotoProblem('No pudimos preparar la foto. Intenta con otra.');
  }

  return smallest;
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}
