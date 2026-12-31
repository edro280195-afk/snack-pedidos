/** La de atrás, o la que está junto a la pantalla. */
export type CameraSide = 'environment' | 'user';

const KEY = 'camara';

/** En una página sin candado el navegador ni siquiera la ofrece. */
const devices = (): MediaDevices | undefined =>
  (navigator as { readonly mediaDevices?: MediaDevices }).mediaDevices;

export const canUseCamera = (): boolean => devices() !== undefined;

/** La que se usó la última vez en este equipo: depende de cómo esté puesta la tableta en el mostrador. */
export const lastSide = (): CameraSide =>
  localStorage.getItem(KEY) === 'user' ? 'user' : 'environment';

export function rememberSide(side: CameraSide): void {
  localStorage.setItem(KEY, side);
}

/** Si el equipo solo tiene una cámara, abre esa. */
export async function openCamera(side: CameraSide): Promise<MediaStream> {
  const available = devices();
  if (available === undefined) {
    throw new DOMException('Sin cámara', 'NotFoundError');
  }

  return available.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: side }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
}

/** Antes de dar permiso el navegador no dice la verdad: se cuentan con una ya abierta. */
export async function countCameras(): Promise<number> {
  const all = (await devices()?.enumerateDevices()) ?? [];
  return all.filter(({ kind }) => kind === 'videoinput').length;
}

/** Por qué no abrió y qué hacer. */
export function cameraProblem(error: unknown): string {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
      return 'Falta permiso para usar la cámara. Permítelo en los ajustes de este equipo e intenta de nuevo.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Este equipo no tiene cámara.';
    case 'NotReadableError':
    case 'AbortError':
      return 'Otra app está usando la cámara. Ciérrala e intenta de nuevo.';
    default:
      return 'No se pudo abrir la cámara.';
  }
}
