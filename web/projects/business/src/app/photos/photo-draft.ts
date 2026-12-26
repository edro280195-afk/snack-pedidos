import { PhotoReady } from '../api/types';
import { PreparedPhoto } from './prepare-photo';
import { PhotoWarning } from './review-pixels';

/** Una foto elegida que se sube mientras la persona sigue con lo suyo. */
export class PhotoDraft {
  readonly preview: string;
  readonly warning: PhotoWarning | null;
  private sending: Promise<PhotoReady> | null = null;

  constructor(
    photo: PreparedPhoto,
    private readonly send: (file: Blob) => Promise<PhotoReady>,
  ) {
    this.file = photo.file;
    this.warning = photo.warning;
    this.preview = URL.createObjectURL(photo.file);
  }

  private readonly file: Blob;

  /** Espera a que quede publicada. Si la subida falló, pedirla otra vez la repite. */
  ready(): Promise<PhotoReady> {
    this.sending ??= this.send(this.file).catch((error: unknown) => {
      this.sending = null;
      throw error;
    });
    return this.sending;
  }

  /** Empieza a subir sin esperar. Si falla, el error sale al pedirla con "ready". */
  start(): void {
    this.ready().catch(() => undefined);
  }

  discard(): void {
    URL.revokeObjectURL(this.preview);
  }
}
