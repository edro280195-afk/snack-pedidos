import { Command, compareArrival, Order, ShopState } from 'shared';
import {
  Pending,
  Refused,
  SavedShop,
  ShopVault,
  Signals,
  VaultChange,
  VaultOwner,
} from '../shop/shop-vault';
import { LocalDatabase, OpenDatabase, SqlStep } from './local-database';

/**
 * Sube cuando cambia la forma de ShopState. Lo guardado con otra forma se descarta y se vuelve a pedir; lo pendiente
 * por enviar se conserva siempre.
 */
const STATE_FORMAT = '1';

const TABLES = [
  'CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS local_order (id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL)',
  `CREATE TABLE IF NOT EXISTS outbox (
    position INTEGER PRIMARY KEY AUTOINCREMENT,
    command_id TEXT NOT NULL UNIQUE,
    data TEXT NOT NULL,
    revision INTEGER)`,
  `CREATE TABLE IF NOT EXISTS refused (
    position INTEGER PRIMARY KEY AUTOINCREMENT,
    command_id TEXT NOT NULL UNIQUE,
    data TEXT NOT NULL)`,
];

/** Todo menos los pedidos. Cada parte va en su renglón, para escribir solo la que cambió. */
const PARTS = ['revision', 'business', 'people', 'catalog', 'day', 'lastDay'] as const;

const UPSERT_META =
  'INSERT INTO meta (name, data) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET data = excluded.data';

/**
 * Lo de la tienda, en SQLite dentro de la tableta. Se guarda lo último que dijo la API y, aparte, los cambios que
 * todavía no tiene. Lo que se ve en pantalla sale siempre de aplicar los segundos sobre lo primero: así nunca se
 * contradicen, aunque la tableta se apague a la mitad.
 */
export class TabletVault extends ShopVault {
  readonly worksOffline = true;

  private slug = '';
  private database: LocalDatabase | null = null;
  private saved: ShopState | null = null;
  /** Una escritura a la vez y en el orden en que se pidieron. */
  private last: Promise<void> = Promise.resolve();

  constructor(private readonly openDatabase: OpenDatabase) {
    super();
  }

  async open({ deviceId, slug }: VaultOwner): Promise<SavedShop> {
    await this.last;
    if (this.database === null || slug !== this.slug) {
      await this.database?.close();
      this.database = null;
      // Una base por tienda: aunque la tableta cambie de dueño, nada se mezcla.
      this.database = await this.openDatabase(`antojo-${slug}`, TABLES);
      this.slug = slug;
    }

    return this.read(this.database, `${STATE_FORMAT} ${deviceId}`);
  }

  save(change: VaultChange): Promise<void> {
    const saving = this.last.then(() => this.write(change));
    this.last = saving.catch(() => undefined);
    return saving;
  }

  private async read(database: LocalDatabase, stateOwner: string): Promise<SavedShop> {
    const meta = new Map(
      (await database.query<{ name: string; data: string }>('SELECT name, data FROM meta')).map(
        (row) => [row.name, JSON.parse(row.data) as unknown],
      ),
    );
    const outbox = await database.query<{ data: string; revision: number | null }>(
      'SELECT data, revision FROM outbox ORDER BY position',
    );
    const refused = await database.query<{ data: string }>(
      'SELECT data FROM refused ORDER BY position',
    );

    // Lo que ve Cocina no le sirve al Mostrador: si la tableta cambió de uso, se vuelve a pedir.
    if (meta.get('owner') !== stateOwner) {
      await database.transaction([
        { sql: 'DELETE FROM local_order', values: [] },
        ...PARTS.map((part) => ({ sql: 'DELETE FROM meta WHERE name = ?', values: [part] })),
        { sql: UPSERT_META, values: ['owner', JSON.stringify(stateOwner)] },
      ]);
      PARTS.forEach((part) => meta.delete(part));
    }

    this.saved = meta.has('revision')
      ? ({
          ...Object.fromEntries(PARTS.map((part) => [part, meta.get(part)])),
          orders: (await database.query<{ data: string }>('SELECT data FROM local_order'))
            .map((row) => JSON.parse(row.data) as Order)
            .sort(compareArrival),
        } as unknown as ShopState)
      : null;

    return {
      state: this.saved,
      pending: outbox.map((row): Pending => ({
        command: JSON.parse(row.data) as Command,
        revision: row.revision,
      })),
      refused: refused.map((row) => JSON.parse(row.data) as Refused),
      signals: (meta.get('signals') as Signals | undefined) ?? null,
    };
  }

  private async write(change: VaultChange): Promise<void> {
    if (this.database === null) {
      throw new Error('Falta abrir la base de la tableta.');
    }

    const steps: SqlStep[] = [
      ...(change.pending ?? []).map(({ command, revision }) => ({
        sql: `INSERT INTO outbox (command_id, data, revision) VALUES (?, ?, ?)
          ON CONFLICT(command_id) DO UPDATE SET data = excluded.data, revision = excluded.revision`,
        values: [command.commandId, JSON.stringify(command), revision],
      })),
      ...(change.settled ?? []).map((id) => ({
        sql: 'DELETE FROM outbox WHERE command_id = ?',
        values: [id],
      })),
      ...(change.refused ?? []).map((entry) => ({
        sql: `INSERT INTO refused (command_id, data) VALUES (?, ?)
          ON CONFLICT(command_id) DO UPDATE SET data = excluded.data`,
        values: [entry.command.commandId, JSON.stringify(entry)],
      })),
      ...(change.reviewed ?? []).map((id) => ({
        sql: 'DELETE FROM refused WHERE command_id = ?',
        values: [id],
      })),
      ...(change.signals
        ? [{ sql: UPSERT_META, values: ['signals', JSON.stringify(change.signals)] }]
        : []),
      ...(change.state ? stateSteps(this.saved, change.state) : []),
    ];
    if (steps.length > 0) {
      await this.database.transaction(steps);
    }

    this.saved = change.state ?? this.saved;
  }
}

/** Solo lo que cambió: en un día lleno, volver a escribir todos los pedidos haría lenta la tableta. */
function stateSteps(before: ShopState | null, after: ShopState): readonly SqlStep[] {
  const known = new Map(before?.orders.map((order) => [order.id, order]));
  const current = new Set(after.orders.map((order) => order.id));
  return [
    ...PARTS.filter((part) => before?.[part] !== after[part]).map((part) => ({
      sql: UPSERT_META,
      values: [part, JSON.stringify(after[part])],
    })),
    ...after.orders
      .filter((order) => known.get(order.id) !== order)
      .map((order) => ({
        sql: 'INSERT INTO local_order (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
        values: [order.id, JSON.stringify(order)],
      })),
    ...Array.from(known.keys())
      .filter((id) => !current.has(id))
      .map((id) => ({ sql: 'DELETE FROM local_order WHERE id = ?', values: [id] })),
  ];
}
