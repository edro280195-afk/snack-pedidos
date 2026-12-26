import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  applyCommand,
  Command,
  CommandBatchResult,
  CommandPayloads,
  CommandResult,
  CommandType,
  mergeChanges,
  Permission,
  REJECTIONS,
  ShopChanges,
  ShopState,
} from 'shared';
import { AppProblem, OFFLINE, readProblem } from '../api/problem';
import { Session } from '../session/session';
import { Notices } from '../ui/notices';
import { LiveChanges } from './live-changes';
import { UnsentCommands } from './unsent-commands';

const PING_MS = 10_000;
const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
const KITCHEN_AWAY_MS = 30_000;

/** Dos fallas seguidas son "sin internet". Una sola puede ser casualidad. */
const FAILURES_TO_BE_OFFLINE = 2;

const NAMES = new Intl.ListFormat('es-MX', { type: 'disjunction' });

/** Lo que pide una pantalla. Quién, cuándo y el identificador los pone ShopStore. */
export type Change = {
  readonly [Type in CommandType]: {
    readonly type: Type;
    readonly payload: CommandPayloads[Type];
  };
}[CommandType];

interface Ping {
  readonly serverTime: string;
  readonly revision: number;
  readonly kitchenSeenAt: string | null;
}

/** Un cambio ya aplicado en pantalla. Se suelta cuando lo que manda la API ya lo incluye. */
interface Pending {
  readonly command: Command;
  /** Vacía mientras la API no contesta. */
  readonly revision: number | null;
}

/**
 * Los pedidos y la caja de la tienda, siempre al día. Es la única puerta para cambiarlos: cada cambio se revisa aquí con
 * las mismas reglas de la API, se ve al instante y se confirma con ella.
 */
@Injectable({ providedIn: 'root' })
export class ShopStore {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly notices = inject(Notices);
  private readonly live = inject(LiveChanges);
  private readonly unsent = inject(UnsentCommands);

  private readonly confirmed = signal<ShopState | null>(null);
  private readonly pending = signal<readonly Pending[]>([]);
  private readonly connected = signal(true);
  private readonly current = signal(Date.now());
  private readonly kitchenSeenAt = signal<string | null>(null);
  private readonly loadProblem = signal<string | null>(null);

  /** Mostrador y Cocina usan este mismo estado, pero no pueden lo mismo. */
  private readonly role = computed(() => this.session.device()?.role ?? 'admin');

  /** Cambia en cada inicio y cada salida: lo que venga de una carga anterior ya no cuenta. */
  private run = 0;
  private failures = 0;
  private clockOffset = 0;
  private sending: Promise<unknown> = Promise.resolve();
  private pulling: Promise<void> | null = null;
  private pullAgain = false;
  private disconnect: (() => void) | null = null;
  private retryNow: () => void = () => undefined;

  readonly state = computed(() => {
    const confirmed = this.confirmed();
    return (
      confirmed &&
      this.pending().reduce(
        (state, { command }) => applyCommand(state, command, this.role()).state,
        confirmed,
      )
    );
  });

  /** El menú. Es el mismo objeto hasta que alguien lo cambia, aunque lleguen pedidos nuevos. */
  readonly catalog = computed(() => this.state()?.catalog);

  readonly online = this.connected.asReadonly();
  readonly problem = this.loadProblem.asReadonly();

  /** La hora de la API, para contar minutos. Avanza sola cada 10 segundos. */
  readonly time = this.current.asReadonly();

  readonly hasKitchen = computed(() => this.kitchenSeenAt() !== null);
  readonly kitchenAway = computed(() => {
    const seenAt = this.kitchenSeenAt();
    return seenAt !== null && this.current() - Date.parse(seenAt) > KITCHEN_AWAY_MS;
  });

  /** Quien tiene la tableta, con los permisos que tiene en este momento. */
  readonly person = computed(() => {
    const id = this.session.person()?.id;
    return this.state()?.people.find((person) => person.id === id) ?? null;
  });

  can(permission: Permission): boolean {
    return this.person()?.permissions.includes(permission) ?? false;
  }

  /** "Ana o Luis": a quién pedírselo. */
  whoCan(permission: Permission): string {
    const people = this.state()?.people ?? [];
    return NAMES.format(
      people
        .filter((person) => person.permissions.includes(permission))
        .map((person) => person.name),
    );
  }

  async start(): Promise<void> {
    this.stop();
    const run = this.run;
    this.confirmed.set(null);
    this.loadProblem.set(null);
    await this.ping();
    try {
      await this.sendForgotten();
      const state = await this.readSnapshot();
      if (run !== this.run) {
        return;
      }

      this.confirmed.set(state);
      this.noteSuccess();
    } catch (error: unknown) {
      if (run === this.run) {
        this.loadProblem.set(readProblem(error).message);
      }

      return;
    }

    const timer = setInterval(() => void this.ping(), PING_MS);
    const leave = this.live.connect((revision) => {
      if (revision === null || revision > this.revision) {
        void this.pull();
      }
    });
    this.disconnect = () => {
      clearInterval(timer);
      leave();
    };
  }

  stop(): void {
    this.run++;
    this.disconnect?.();
    this.disconnect = null;
  }

  /** La hora de la API en este instante. El reloj de una tableta puede estar mal. */
  now(): string {
    return new Date(Date.now() + this.clockOffset).toISOString();
  }

  /**
   * Hace los cambios, en orden. Termina cuando la API los confirmó, y si alguno no se pudo lanza el motivo. Si se corta
   * el internet a la mitad sigue intentando: el mismo cambio nunca se aplica dos veces.
   */
  async send(...changes: readonly Change[]): Promise<readonly CommandResult[]> {
    const state = this.state();
    const staffMemberId = this.session.person()?.id;
    if (state === null || staffMemberId === undefined || !this.connected()) {
      throw new AppProblem(OFFLINE.code, OFFLINE.message);
    }

    const occurredAt = this.now();
    const commands = changes.map((change): Command => ({
      commandId: crypto.randomUUID(),
      staffMemberId,
      occurredAt,
      ...change,
    }));
    this.check(state, commands);

    this.pending.update((pending) => [
      ...pending,
      ...commands.map((command) => ({ command, revision: null })),
    ]);
    this.remember();
    const work = this.sending.then(() => this.deliver(commands));
    this.sending = work.catch(() => undefined);

    const results = await work;
    const refused = results.find((result) => !wasApplied(result));
    if (refused) {
      throw new AppProblem(refused.code ?? 'rejected', refused.reason ?? 'No se pudo guardar');
    }

    return results;
  }

  private get revision(): number {
    return this.confirmed()?.revision ?? -1;
  }

  /** Lo que de todos modos se rechazaría ni se manda: el motivo sale al instante. */
  private check(state: ShopState, commands: readonly Command[]): void {
    let next = state;
    for (const command of commands) {
      const outcome = applyCommand(next, command, this.role());
      if (outcome.rejection !== null) {
        throw new AppProblem(outcome.rejection, REJECTIONS[outcome.rejection]);
      }

      next = outcome.state;
    }
  }

  private async deliver(commands: readonly Command[]): Promise<readonly CommandResult[]> {
    try {
      const { results } = await this.post(commands);
      this.settle(results);
      return results;
    } catch (error: unknown) {
      const ids = new Set(commands.map((command) => command.commandId));
      this.pending.update((pending) =>
        pending.filter(({ command }) => !ids.has(command.commandId)),
      );
      throw error;
    } finally {
      this.remember();
      void this.pull();
    }
  }

  private async post(commands: readonly Command[]): Promise<CommandBatchResult> {
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await firstValueFrom(
          this.http.post<CommandBatchResult>('/api/device/commands', { commands }),
        );
        this.noteSuccess();
        return result;
      } catch (error: unknown) {
        if (!isTemporary(error)) {
          throw error;
        }

        this.noteFailure();
        await this.wait(RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
      }
    }
  }

  private settle(results: readonly CommandResult[]): void {
    const answers = new Map(results.map((result) => [result.commandId, result]));
    this.pending.update((pending) =>
      pending.flatMap((entry) => {
        const result = answers.get(entry.command.commandId);
        if (!result) {
          return [entry];
        }

        return wasApplied(result)
          ? [{ command: withFolio(entry.command, result.folio), revision: result.revision }]
          : [];
      }),
    );
  }

  private remember(): void {
    this.unsent.write(
      this.pending()
        .filter((entry) => entry.revision === null)
        .map((entry) => entry.command),
    );
  }

  /** La página se recargó antes de saber si algo había llegado. */
  private async sendForgotten(): Promise<void> {
    const mine = new Set(this.pending().map((entry) => entry.command.commandId));
    const commands = this.unsent.read().filter((command) => !mine.has(command.commandId));
    if (commands.length === 0) {
      return;
    }

    let refused: string | null | undefined;
    try {
      const { results } = await firstValueFrom(
        this.http.post<CommandBatchResult>('/api/device/commands', { commands }),
      );
      refused = results.find((result) => !wasApplied(result))?.reason;
    } catch (error: unknown) {
      if (isTemporary(error)) {
        throw error;
      }

      refused = readProblem(error).message;
    }

    this.unsent.write([]);
    if (refused) {
      this.notices.warn(`Algo no se guardó. ${refused}`);
    }
  }

  /** Espera antes de reintentar, o menos si vuelve el internet. */
  private async wait(milliseconds: number): Promise<void> {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, milliseconds);
      this.retryNow = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  /** Pide lo que cambió. Si ya se estaba pidiendo, se vuelve a pedir al terminar. */
  private pull(): Promise<void> {
    if (this.pulling !== null) {
      this.pullAgain = true;
      return this.pulling;
    }

    this.pulling = this.readChanges().finally(() => {
      this.pulling = null;
      if (this.pullAgain) {
        this.pullAgain = false;
        void this.pull();
      }
    });
    return this.pulling;
  }

  private async readChanges(): Promise<void> {
    const before = this.confirmed();
    if (before === null) {
      return;
    }

    let next: ShopState;
    try {
      const changes = await firstValueFrom(
        this.http.get<ShopChanges>(`/api/device/changes?since=${String(before.revision)}`),
      );
      next = mergeChanges(before, changes);
    } catch (error: unknown) {
      if (readProblem(error).code !== 'snapshot_required') {
        // La siguiente señal lo vuelve a intentar.
        return;
      }

      try {
        next = await this.readSnapshot();
      } catch {
        return;
      }
    }

    // Si algo mío va en camino, primero hay que saber en qué revisión quedó: si no, se contaría dos veces.
    await this.sending;
    if (this.confirmed() !== before) {
      this.pullAgain = true;
      return;
    }

    this.confirmed.set(next);
    this.pending.update((pending) =>
      pending.filter((entry) => entry.revision === null || entry.revision > next.revision),
    );
  }

  private readSnapshot(): Promise<ShopState> {
    return firstValueFrom(this.http.get<ShopState>('/api/device/snapshot'));
  }

  private async ping(): Promise<void> {
    const sentAt = Date.now();
    try {
      const { serverTime, revision, kitchenSeenAt } = await firstValueFrom(
        this.http.get<Ping>('/api/device/ping'),
      );
      this.clockOffset = Date.parse(serverTime) - (sentAt + Date.now()) / 2;
      this.kitchenSeenAt.set(kitchenSeenAt);
      const wasOffline = !this.connected();
      this.noteSuccess();
      this.retryNow();
      if (this.confirmed() !== null && (wasOffline || revision > this.revision)) {
        void this.pull();
      }
    } catch (error: unknown) {
      if (isTemporary(error)) {
        this.noteFailure();
      }
    }

    this.current.set(Date.now() + this.clockOffset);
  }

  private noteSuccess(): void {
    this.failures = 0;
    this.connected.set(true);
  }

  private noteFailure(): void {
    this.failures++;
    if (this.failures >= FAILURES_TO_BE_OFFLINE) {
      this.connected.set(false);
    }
  }
}

/** No llegó o el servidor estaba ocupado: se puede repetir tal cual. */
function isTemporary(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500)
  );
}

function wasApplied(result: CommandResult): boolean {
  return result.status === 'applied' || result.originalStatus === 'applied';
}

/** Si otro mostrador ganó el número, la API asignó el siguiente. */
function withFolio(command: Command, folio: number | null): Command {
  return command.type === 'order.create' && folio !== null
    ? { ...command, payload: { ...command.payload, folio } }
    : command;
}
