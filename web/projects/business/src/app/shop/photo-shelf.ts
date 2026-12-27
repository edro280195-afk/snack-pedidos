/** Las fotos guardadas en la tableta. Solo existe en la app instalada: el navegador ya tiene su propia memoria. */
export abstract class PhotoShelf {
  /** Carpeta donde está esa foto en todas sus medidas, o nada si todavía no se baja. */
  abstract folderOf(photoId: string): string | null;
}
