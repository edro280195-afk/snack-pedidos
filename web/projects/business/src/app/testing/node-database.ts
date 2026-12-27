import { LocalDatabase, SqlStep, SqlValue } from '../native/local-database';

interface Statement {
  all(...values: readonly SqlValue[]): unknown[];
  run(...values: readonly SqlValue[]): unknown;
}

interface Sqlite {
  exec(sql: string): void;
  prepare(sql: string): Statement;
}

declare const process: {
  getBuiltinModule(name: 'node:sqlite'): { DatabaseSync: new (path: string) => Sqlite };
};

/** Un SQLite de verdad para las pruebas. Las bases sobreviven a "reiniciar la tableta" y se pueden hacer fallar. */
export class NodeDatabases {
  /** La siguiente transacción se queda a la mitad, como si se apagara la tableta. */
  failNext = false;
  private readonly files = new Map<string, Sqlite>();

  readonly open = (name: string, tables: readonly string[]): Promise<LocalDatabase> => {
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const database = this.files.get(name) ?? new DatabaseSync(':memory:');
    this.files.set(name, database);
    tables.forEach((table) => {
      database.exec(table);
    });
    return Promise.resolve({
      query: <Row>(sql: string) => Promise.resolve(database.prepare(sql).all() as Row[]),
      transaction: (steps) => this.run(database, steps),
      close: () => Promise.resolve(),
    });
  };

  get names(): readonly string[] {
    return Array.from(this.files.keys());
  }

  count(name: string, table: string): number {
    return this.files.get(name)?.prepare(`SELECT * FROM ${table}`).all().length ?? 0;
  }

  private run(database: Sqlite, steps: readonly SqlStep[]): Promise<void> {
    database.exec('BEGIN');
    try {
      steps.forEach(({ sql, values }) => {
        database.prepare(sql).run(...values);
      });
      if (this.failNext) {
        this.failNext = false;
        throw new Error('Se apagó la tableta');
      }

      database.exec('COMMIT');
      return Promise.resolve();
    } catch (error: unknown) {
      database.exec('ROLLBACK');
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
