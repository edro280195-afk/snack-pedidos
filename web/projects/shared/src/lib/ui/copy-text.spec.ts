import { afterEach, beforeEach, vi } from 'vitest';
import { copyText } from './copy-text';

describe('Copiar', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(() => {
    writeText.mockReset();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'execCommand');
  });

  /** Lo que hace el navegador con Ctrl+C: avisa y se lleva lo que le pongan. */
  function allowKeyboardCopy(): string[] {
    const taken: string[] = [];
    Reflect.set(document, 'execCommand', () => {
      const event = new Event('copy', { bubbles: true, cancelable: true });
      Reflect.set(event, 'clipboardData', {
        setData: (_type: string, text: string) => taken.push(text),
      });
      document.dispatchEvent(event);
      return true;
    });
    return taken;
  }

  it('copia el texto', async () => {
    writeText.mockResolvedValue();
    expect(await copyText('abc')).toBe(true);
    expect(writeText).toHaveBeenCalledExactlyOnceWith('abc');
  });

  it('si el navegador niega el permiso, copia como con el teclado', async () => {
    writeText.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    const taken = allowKeyboardCopy();
    expect(await copyText('abc')).toBe(true);
    expect(taken).toEqual(['abc']);
  });

  it('nunca dice que copió si no pudo', async () => {
    writeText.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    expect(await copyText('abc')).toBe(false);

    Reflect.set(document, 'execCommand', () => true);
    expect(await copyText('abc')).toBe(false);
  });
});
