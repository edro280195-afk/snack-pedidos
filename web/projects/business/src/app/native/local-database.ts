export type SqlValue = string | number | null;

export interface SqlStep {
  readonly sql: string;
  readonly values: readonly SqlValue[];
}

/** Lo que TabletVault necesita de SQLite. En las pruebas es el SQLite de Node; en la tableta, el de Capacitor. */
export interface LocalDatabase {
  query<Row>(sql: string): Promise<readonly Row[]>;
  /** O se hacen todos los pasos o ninguno. */
  transaction(steps: readonly SqlStep[]): Promise<void>;
  close(): Promise<void>;
}

/** Abre la base con ese nombre, o la crea con esas tablas. */
export type OpenDatabase = (name: string, tables: readonly string[]) => Promise<LocalDatabase>;
