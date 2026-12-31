import { fakeCamera, photoFile } from '../testing/fake-camera';
import { prepareCover, prepareLogo, preparePhoto } from './prepare-photo';

describe('Preparar una foto', () => {
  it('queda en WebP y ligera', async () => {
    fakeCamera();

    const photo = await preparePhoto(photoFile());

    expect(photo.file.type).toBe('image/webp');
    expect(photo.warning).toBeNull();
  });

  it('baja la calidad hasta que pesa menos de 400 KB', async () => {
    const tried: number[] = [];
    fakeCamera({
      size: (quality) => {
        tried.push(quality);
        return quality > 0.6 ? 900_000 : 300_000;
      },
    });

    const photo = await preparePhoto(photoFile());

    expect(photo.file.size).toBe(300_000);
    expect(Math.min(...tried)).toBe(0.55);
  });

  it('en Safari usa JPG', async () => {
    fakeCamera({ webp: false });

    expect((await preparePhoto(photoFile())).file.type).toBe('image/jpeg');
  });

  it('avisa si salió oscura, pero la deja usar', async () => {
    fakeCamera({ dark: true });

    expect((await preparePhoto(photoFile())).warning).toBe('dark');
  });

  it('rechaza lo que no sirve y dice qué hacer', async () => {
    const camera = fakeCamera();

    await expect(preparePhoto(photoFile('virus.jpg', 'text/html'))).rejects.toThrow(
      'No pudimos abrir ese archivo. Elige otra foto.',
    );

    camera.height = 599;
    await expect(preparePhoto(photoFile())).rejects.toThrow('La foto es muy chica. Toma otra.');

    const heavy = photoFile();
    Object.defineProperty(heavy, 'size', { value: 15 * 1024 * 1024 + 1 });
    await expect(preparePhoto(heavy)).rejects.toThrow('más de 15 MB');
  });
});

describe('Preparar una portada', () => {
  it('también sale de una foto tomada con el celular parado', async () => {
    const camera = fakeCamera();
    camera.width = 3000;
    camera.height = 4000;
    expect((await prepareCover(photoFile())).type).toBe('image/webp');
  });

  it('rechaza una que se vería borrosa a lo ancho', async () => {
    const camera = fakeCamera();
    camera.width = 1600;
    camera.height = 600;
    await expect(prepareCover(photoFile())).rejects.toThrow('La foto es muy chica. Toma otra.');
  });
});

describe('Preparar un logo', () => {
  it('acepta uno chico o alargado, que como foto no serviría', async () => {
    const camera = fakeCamera();
    camera.width = 400;
    camera.height = 120;

    await expect(preparePhoto(photoFile())).rejects.toThrow('La foto es muy chica.');
    expect((await prepareLogo(photoFile('logo.png', 'image/png'))).type).toBe('image/webp');
  });

  it('avisa si es tan chico que se vería borroso en la tele', async () => {
    const camera = fakeCamera();
    camera.width = 96;
    camera.height = 96;

    await expect(prepareLogo(photoFile('icono.png', 'image/png'))).rejects.toThrow(
      'El logo es muy chico. Elige otro.',
    );
  });
});
