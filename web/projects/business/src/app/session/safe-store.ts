/**
 * Lo que la app instalada guarda cifrado en la tableta: sus credenciales y quién puede entrar sin internet. En el
 * navegador no existe, porque ahí la credencial es una cookie que la página no puede leer.
 */
export abstract class SafeStore {
  /** Al instante: todo se lee una vez, al abrir la app. */
  abstract read(name: string): string | null;

  /** Termina cuando ya quedó guardado. */
  abstract write(name: string, value: string | null): Promise<void>;
}
