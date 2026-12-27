import { registerPlugin } from '@capacitor/core';
import { OpenDatabase, SqlValue } from './local-database';

interface Named {
  readonly database: string;
  readonly readonly: false;
}

/** Lo que se usa de @capacitor-community/sqlite. Su paquete web arrastra otro SQLite que aquí no hace falta. */
interface SqlitePlugin {
  createConnection(options: Named & { version: number; encrypted: false }): Promise<void>;
  closeConnection(options: Named): Promise<void>;
  open(options: Named): Promise<void>;
  execute(options: Named & { statements: string; transaction: boolean }): Promise<unknown>;
  query(options: Named & { statement: string; values: [] }): Promise<{ values: unknown[] }>;
  executeSet(
    options: Named & {
      set: readonly { statement: string; values: readonly SqlValue[] }[];
      transaction: true;
      returnMode: 'no';
    },
  ): Promise<unknown>;
}

const sqlite = registerPlugin<SqlitePlugin>('CapacitorSQLite');

export const openCapacitorDatabase: OpenDatabase = async (name, tables) => {
  const named: Named = { database: name, readonly: false };
  // Si solo se recargó la pantalla, Android la dejó abierta.
  await sqlite.closeConnection(named).catch(() => undefined);
  await sqlite.createConnection({ ...named, version: 1, encrypted: false });
  await sqlite.open(named);
  // Lo guardado ya está en disco cuando la pantalla dice que se vendió, aunque se vaya la luz.
  await sqlite.execute({ ...named, statements: 'PRAGMA synchronous = FULL;', transaction: false });
  for (const table of tables) {
    await sqlite.execute({ ...named, statements: `${table};`, transaction: false });
  }

  return {
    query: async <Row>(sql: string) =>
      (await sqlite.query({ ...named, statement: sql, values: [] })).values as Row[],
    transaction: async (steps) => {
      const set = steps.map(({ sql, values }) => ({ statement: sql, values }));
      await sqlite.executeSet({ ...named, set, transaction: true, returnMode: 'no' });
    },
    close: () => sqlite.closeConnection(named),
  };
};
