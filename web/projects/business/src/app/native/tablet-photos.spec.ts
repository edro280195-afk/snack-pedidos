import { PhotoFiles, TabletPhotos } from './tablet-photos';

const PHOTOS = { slug: 'elotes-luna', photosUrl: 'https://fotos.ejemplo.test/luna' };
const FOLDER = 'https://localhost/_capacitor_file_/fotos/elotes-luna';

/** La memoria de la tableta, con un internet que se puede cortar. */
class FakeFiles implements PhotoFiles {
  readonly folders = new Map<string, Set<string>>();
  readonly downloads: string[] = [];
  broken: string | null = null;

  list(folder: string): Promise<readonly string[]> {
    return Promise.resolve(Array.from(this.in(folder)));
  }

  download(url: string, folder: string, file: string): Promise<void> {
    if (this.broken !== null && url.includes(this.broken)) {
      return Promise.reject(new Error('Sin internet'));
    }

    this.downloads.push(url);
    this.in(folder).add(file);
    return Promise.resolve();
  }

  remove(folder: string, file: string): Promise<void> {
    this.in(folder).delete(file);
    return Promise.resolve();
  }

  address(folder: string): Promise<string> {
    return Promise.resolve(`https://localhost/_capacitor_file_/${folder}`);
  }

  in(folder: string): Set<string> {
    const files = this.folders.get(folder) ?? new Set();
    this.folders.set(folder, files);
    return files;
  }
}

describe('Fotos guardadas en la tableta', () => {
  it('baja las tres medidas y las encuentra al volver a abrir, sin bajarlas otra vez', async () => {
    const files = new FakeFiles();
    const photos = new TabletPhotos(files);
    expect(photos.folderOf('elote')).toBeNull();
    await photos.keep({ ...PHOTOS, photoIds: ['elote'] });
    expect(photos.folderOf('elote')).toBe(FOLDER);
    expect(files.downloads).toEqual([
      'https://fotos.ejemplo.test/luna/elote-160.webp',
      'https://fotos.ejemplo.test/luna/elote-320.webp',
      'https://fotos.ejemplo.test/luna/elote-640.webp',
    ]);

    const reopened = new TabletPhotos(files);
    await reopened.keep({ ...PHOTOS, photoIds: ['elote'] });
    expect(reopened.folderOf('elote')).toBe(FOLDER);
    expect(files.downloads).toHaveLength(3);
  });

  it('una foto a medias no se usa: la completa cuando puede y no detiene a las demás', async () => {
    const files = new FakeFiles();
    files.broken = 'elote-640';
    const photos = new TabletPhotos(files);
    await photos.keep({ ...PHOTOS, photoIds: ['elote', 'papas'] });
    expect(photos.folderOf('elote')).toBeNull();
    expect(photos.folderOf('papas')).toBe(FOLDER);

    files.broken = null;
    await photos.keep({ ...PHOTOS, photoIds: ['elote', 'papas'] });
    expect(photos.folderOf('elote')).toBe(FOLDER);
    expect(files.downloads).toHaveLength(6);
  });

  it('borra las que ya no están en el menú, y solo las de esa tienda', async () => {
    const files = new FakeFiles();
    files.in('fotos/mariscos-sol').add('camaron-160.webp');
    const photos = new TabletPhotos(files);
    await photos.keep({ ...PHOTOS, photoIds: ['elote', 'papas'] });
    await photos.keep({ ...PHOTOS, photoIds: ['papas'] });
    expect(files.in('fotos/elotes-luna').size).toBe(3);
    expect(photos.folderOf('elote')).toBeNull();
    expect(files.in('fotos/mariscos-sol').size).toBe(1);
  });

  it('si el menú cambia mientras baja, termina con lo último', async () => {
    const files = new FakeFiles();
    const photos = new TabletPhotos(files);
    await Promise.all([
      photos.keep({ ...PHOTOS, photoIds: ['elote', 'papas'] }),
      photos.keep({ ...PHOTOS, photoIds: ['agua'] }),
    ]);
    expect(photos.folderOf('agua')).toBe(FOLDER);
    expect(Array.from(files.in('fotos/elotes-luna'))).toEqual([
      'agua-160.webp',
      'agua-320.webp',
      'agua-640.webp',
    ]);
  });
});
