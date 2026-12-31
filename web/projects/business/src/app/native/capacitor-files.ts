import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { PhotoFiles } from './tablet-photos';

const directory = Directory.Data;
const HALF_DONE = '.part';

/** La carpeta privada de la app: nadie más la ve y se borra al desinstalarla. */
export const capacitorFiles: PhotoFiles = {
  async list(folder) {
    await Filesystem.mkdir({ directory, path: folder, recursive: true }).catch(() => undefined);
    const { files } = await Filesystem.readdir({ directory, path: folder });
    return files.map((file) => file.name);
  },
  async download(url, folder, file) {
    const path = `${folder}/${file}`;
    // FileTransfer no sirve: hasta Android 10 pide permiso para los archivos de la tableta, aunque la carpeta sea privada.
    const answer = await CapacitorHttp.get({
      url,
      responseType: 'blob',
      connectTimeout: 10_000,
      readTimeout: 20_000,
    });
    const photo: unknown = answer.data;
    if (answer.status !== 200 || typeof photo !== 'string') {
      throw new Error(`No se pudo bajar la foto (${String(answer.status)})`);
    }

    await Filesystem.writeFile({ directory, path: path + HALF_DONE, data: photo });
    await Filesystem.rename({
      directory,
      from: path + HALF_DONE,
      to: path,
      toDirectory: directory,
    });
  },
  async remove(folder, file) {
    await Filesystem.deleteFile({ directory, path: `${folder}/${file}` });
  },
  async address(folder) {
    const { uri } = await Filesystem.getUri({ directory, path: folder });
    return Capacitor.convertFileSrc(uri).replace(/\/$/, '');
  },
};
