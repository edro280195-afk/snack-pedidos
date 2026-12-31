import { vi } from 'vitest';

/** La cámara del equipo y su lector de QR. jsdom no tiene ninguno de los dos. */
export class FakeScanner {
  /** Lo que tiene enfrente en este momento. */
  shows: string | null = null;
  /** Hacia dónde se pidió cada vez que se abrió. */
  readonly opened: string[] = [];
  on = 0;
  cameras = 2;
  /** El error del navegador, si no la deja abrir. */
  refusal: string | null = null;

  static install(): FakeScanner {
    const scanner = new FakeScanner();
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator) as Navigator, {
        mediaDevices: {
          getUserMedia: (options: { readonly video: { readonly facingMode: { ideal: string } } }) =>
            scanner.open(options.video.facingMode.ideal),
          enumerateDevices: () =>
            Promise.resolve(
              Array.from({ length: scanner.cameras }, () => ({ kind: 'videoinput' })),
            ),
        },
      }),
    );
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        static getSupportedFormats(): Promise<readonly string[]> {
          return Promise.resolve(['ean_13', 'qr_code']);
        }

        detect(): Promise<readonly { readonly rawValue: string }[]> {
          return Promise.resolve(scanner.shows === null ? [] : [{ rawValue: scanner.shows }]);
        }
      },
    );
    HTMLMediaElement.prototype.play = () => Promise.resolve();
    return scanner;
  }

  private open(side: string): Promise<unknown> {
    this.opened.push(side);
    if (this.refusal !== null) {
      return Promise.reject(new DOMException('no', this.refusal));
    }

    this.on++;
    let isOn = true;
    const stop = (): void => {
      this.on -= isOn ? 1 : 0;
      isOn = false;
    };
    return Promise.resolve({ getTracks: () => [{ stop }] });
  }
}
