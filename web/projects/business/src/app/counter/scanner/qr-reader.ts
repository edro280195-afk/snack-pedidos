/** Dice qué QR se ve en este momento, o nulo si no hay ninguno. */
export type QrReader = (video: HTMLVideoElement) => Promise<string | null>;

/** El lector que ya traen Android y algunos navegadores. TypeScript todavía no lo conoce. */
interface NativeDetector {
  detect(source: HTMLVideoElement): Promise<readonly { readonly rawValue: string }[]>;
}

interface NativeDetectorClass {
  new (options: { readonly formats: readonly string[] }): NativeDetector;
  getSupportedFormats(): Promise<readonly string[]>;
}

const FORMAT = 'qr_code';

/** Más grande no lee mejor un QR que llena la cámara, y en una tableta lenta tarda el doble. */
const LONGEST_SIDE = 640;

/** El del equipo es más rápido. iPhone y casi todas las computadoras no lo tienen: ahí se usa el nuestro. */
export async function openQrReader(): Promise<QrReader> {
  const native = await openNative();
  if (native === null) {
    return openOurs();
  }

  let ours: QrReader | null = null;
  return async (video) => {
    if (ours !== null) {
      return ours(video);
    }

    try {
      return (await native.detect(video)).at(0)?.rawValue ?? null;
    } catch {
      // Android lo anuncia aunque le falten los servicios de Google que lo hacen funcionar.
      ours = await openOurs();
      return ours(video);
    }
  };
}

async function openNative(): Promise<NativeDetector | null> {
  const { BarcodeDetector } = globalThis as { readonly BarcodeDetector?: NativeDetectorClass };
  try {
    const formats = (await BarcodeDetector?.getSupportedFormats()) ?? [];
    return BarcodeDetector !== undefined && formats.includes(FORMAT)
      ? new BarcodeDetector({ formats: [FORMAT] })
      : null;
  } catch {
    return null;
  }
}

async function openOurs(): Promise<QrReader> {
  const { default: decode } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return (video) => {
    // Solo el cuadro del centro, donde las esquinas piden poner el código: así se ve con más detalle.
    const { videoWidth: width, videoHeight: height } = video;
    const crop = Math.min(width, height);
    const side = Math.min(crop, LONGEST_SIDE);
    if (context === null || side === 0) {
      return Promise.resolve(null);
    }

    canvas.width = side;
    canvas.height = side;
    context.drawImage(video, (width - crop) / 2, (height - crop) / 2, crop, crop, 0, 0, side, side);
    const { data } = context.getImageData(0, 0, side, side);
    return Promise.resolve(
      decode(data, side, side, { inversionAttempts: 'dontInvert' })?.data ?? null,
    );
  };
}
