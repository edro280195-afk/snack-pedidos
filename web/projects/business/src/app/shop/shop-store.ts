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
  OFFLINE_PERMISSIONS,
  orderNumber,
  Permission,
  REJECTIONS,
  ShopChanges,
  ShopState,
} from 'shared';
import { AppProblem, OFFLINE, readProblem } from '../api/problem';
import { Session } from '../session/session';
import { Notices } from '../ui/notices';
import { ConnectionLog } from './connection-log';
import { LiveChanges } from './live-changes';
import { withoutSigns } from './plain-command';
import { OtherCounter, Pending, Refused, SavedShop, ShopVault, Signals } from './shop-vault';

const PING_MS = 10_000;
const PING_TIMEOUT_MS = 5_000;
const SECOND_PING_MS = 1_500;
const SEND_TIMEOUT_MS = 30_000;
const READ_TIMEOUT_MS = 30_000;
const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
const KITCHEN_AWAY_MS = 30_000;
const CLOCK_DRIFT_MS = 5_000;

/** Lo que acepta la API en un solo envío. */
const MAX_BATCH = 100;

/** Dos fallas seguidas son "sin internet". Una sola puede ser casualidad. */
const FAILURES_TO_BE_OFFLINE = 2;

/** Con lo tocado ya guardado en la tableta, no vale la pena hacer esperar al cliente más que esto. */
const ANSWER_MS = 2_500;

const EMPTY_LISTS = { stockAlerts: [], suppliers: [], pendingPurchases: [], pickups: [] } as const;

/** Lo que no trae un estado guardado por una versión anterior de la app, o una API que falta publicar. */
function complete<T extends ShopState | ShopChanges>(state: T): T {
  const orders = state.orders.map((order) =>
    Object.assign({ source: 'counter', promisedAt: null, phone: null }, order),
  );
  return { ...EMPTY_LISTS, ...state, orders };
}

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
  readonly otherCounters: readonly OtherCounter[];
}

/** La pantalla que espera saber si su cambio se aceptó. */
interface Waiter {
  readonly resolve: (result: CommandResult) => void;
  readonly reject: (error: unknown) => void;
}

/**
 * Los pedidos y la caja de la tienda, siempre al día. Es la única puerta para cambiarlos: cada cambio se revisa aquí con
 * las mismas reglas de la API, se guarda en el equipo, se ve al instante y se confirma con ella. En la app instalada
 * también se vende sin internet: lo pendiente se manda solo, en orden y sin repetirse.
 */
@Injectable({ providedIn: 'root' })
export class ShopStore {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly notices = inject(Notices);
  private readonly live = inject(LiveChanges);
  private readonly vault = inject(ShopVault);
  private readonly log = inject(ConnectionLog);

  /** Lo último que dijo la API. */
  private readonly confirmed = signal<ShopState | null>(null);
  private readonly pending = signal<readonly Pending[]>([]);
  /** Lo que se ve: lo confirmado con lo pendiente ya aplicado. */
  private readonly visible = signal<ShopState | null>(null);
  private readonly refusedChanges = signal<readonly Refused[]>([]);
  private readonly connected = signal(true);
  private readonly isCatchingUp = signal(false);
  private readonly current = signal(Date.now());
  private readonly signals = signal<Signals>({
    kitchenSeenAt: null,
    otherCounters: [],
    clockOffset: 0,
  });
  private readonly loadProblem = signal<string | null>(null);

  /** Mostrador y Cocina usan este mismo estado, pero no pueden lo mismo. */
  private readonly role = computed(() => this.session.device()?.role ?? 'admin');

  /** Cambia en cada inicio y cada salida: lo que venga de una carga anterior ya no cuenta. */
  private run = 0;
  private deviceId = '';
  private failures = 0;
  private firstFailureAt = '';
  private readonly waiting = new Map<string, Waiter>();
  private flushing: Promise<void> | null = null;
  private pulling: Promise<void> | null = null;
  private pullAgain = false;
  private pinging = false;
  private secondPing: ReturnType<typeof setTimeout> | undefined;
  private disconnect: (() => void) | null = null;
  private retryNow: () => void = () => undefined;

  readonly state = this.visible.asReadonly();

  /** El menú. Es el mismo objeto hasta que alguien lo cambia, aunque lleguen pedidos nuevos. */
  readonly catalog = computed(() => this.state()?.catalog);

  readonly online = this.connected.asReadonly();
  readonly problem = this.loadProblem.asReadonly();

  /** Si aquí se puede seguir vendiendo sin internet. */
  readonly worksOffline = this.vault.worksOffline;

  /** Cambios que la API todavía no tiene. */
  readonly unsent = computed(
    () => this.pending().filter((entry) => entry.revision === null).length,
  );

  /** Volvió el internet y se está mandando lo que quedó. */
  readonly catchingUp = this.isCatchingUp.asReadonly();
  readonly refused = this.refusedChanges.asReadonly();

  /** La hora de la API, para contar minutos. Avanza sola cada 10 segundos. */
  readonly time = this.current.asReadonly();

  readonly hasKitchen = computed(() => this.signals().kitchenSeenAt !== null);
  readonly kitchenAway = computed(() => {
    const seenAt = this.signals().kitchenSeenAt;
    return seenAt !== null && this.current() - Date.parse(seenAt) > KITCHEN_AWAY_MS;
  });
  readonly otherCounters = computed(() => this.signals().otherCounters);

  /**
   * Va junto al número de los pedidos que se toman sin internet si hay otro mostrador: así dos clientes nunca oyen el
   * mismo.
   */
  readonly folioLetter = computed(() =>
    !this.online() && this.otherCounters().length > 0
      ? (this.session.device()?.letter ?? null)
      : null,
  );

  /** Con la caja abierta manda ese día: pudo abrirse antes de empezar a vender de verdad. */
  readonly practicing = computed(() => {
    const state = this.state();
    return state !== null && (state.day?.isPractice ?? state.business.planStatus === 'practice');
  });

  /** La API no puede confirmar en este momento quién lo hace: queda marcado así. */
  readonly unconfirmed = computed(() => !this.online() || this.session.unconfirmed());

  /** Quien tiene la tableta, con los permisos que tiene en este momento. */
  readonly person = computed(() => {
    const id = this.session.person()?.id;
    return this.state()?.people.find((person) => person.id === id) ?? null;
  });

  can(permission: Permission): boolean {
    return (
      (this.person()?.permissions.includes(permission) ?? false) &&
      (!this.session.unconfirmed() || OFFLINE_PERMISSIONS[this.role()].includes(permission))
    );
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
    const deviceId = this.session.device()?.id ?? '';
    if (deviceId !== this.deviceId) {
      this.forget(deviceId);
    }

    this.loadProblem.set(null);
    if (!this.worksOffline) {
      this.confirmed.set(null);
      this.show();
    }

    try {
      const slug = this.session.business()?.slug ?? '';
      const saved = await this.vault.open({ deviceId, slug });
      if (run !== this.run) {
        return;
      }

      this.restore(saved);
      if (this.confirmed() !== null) {
        void this.ping();
      } else {
        await this.ping();
        await this.sendOnce();
        const state = await this.readSnapshot();
        if (run !== this.run) {
          return;
        }

        this.accept(state);
        this.noteSuccess();
      }
    } catch (error: unknown) {
      if (run === this.run) {
        this.loadProblem.set(readProblem(error).message);
      }

      return;
    }

    this.listen();
  }

  stop(): void {
    this.run++;
    this.disconnect?.();
    this.disconnect = null;
  }

  /** La hora de la API en este instante. El reloj de una tableta puede estar mal. */
  now(): string {
    return new Date(Date.now() + this.signals().clockOffset).toISOString();
  }

  /**
   * Hace los cambios, en orden. Termina cuando la API los confirmó, y si alguno no se pudo lanza el motivo. Si se corta
   * el internet a la mitad sigue intentando: el mismo cambio nunca se aplica dos veces. En la app instalada basta con
   * que queden guardados en la tableta: si la API no contesta pronto, se mandan después.
   */
  async send(...changes: readonly Change[]): Promise<readonly CommandResult[]> {
    const state = this.visible();
    const staffMemberId = this.session.person()?.id;
    if (
      state === null ||
      staffMemberId === undefined ||
      (!this.connected() && !this.worksOffline)
    ) {
      throw new AppProblem(OFFLINE.code, OFFLINE.message);
    }

    const occurredAt = this.now();
    return this.push(
      state,
      changes.map((change): Command => ({
        commandId: crypto.randomUUID(),
        staffMemberId,
        occurredAt,
        ...change,
      })),
    );
  }

  /**
   * La entrada o la salida de alguien que no tiene la tableta: su PIN ya se revisó aquí, sin internet. Repetirla con el
   * mismo identificador no la registra dos veces. Regresa la hora que le tocó.
   */
  async markOffline(
    staffMemberId: string,
    commandId: string,
    mark: Pick<CommandPayloads['attendance.mark'], 'attendanceId' | 'kind'>,
  ): Promise<string> {
    const state = this.visible();
    if (state === null) {
      throw new AppProblem(OFFLINE.code, OFFLINE.message);
    }

    const occurredAt = this.now();
    await this.push(state, [
      {
        commandId,
        staffMemberId,
        occurredAt,
        type: 'attendance.mark',
        payload: { ...mark, offline: true },
      },
    ]);
    return occurredAt;
  }

  /**
   * La API ya registró la entrada o la salida. Se anota aquí sin esperar el aviso: si el internet se va justo después, a
   * quien ya entró se le registraría otra entrada al irse.
   */
  noteAttendance(staffMemberId: string, checkedInAt: string | null): void {
    const state = this.confirmed();
    if (state !== null) {
      const people = state.people.map((person) =>
        person.id === staffMemberId ? { ...person, checkedInAt } : person,
      );
      this.accept({ ...state, people });
    }
  }

  /**
   * Vuelve a mandar lo que se rechazó, a nombre de quien tiene la tableta. Conserva la hora en que pasó. Va de uno en
   * uno: lo que tampoco se pueda ahora sigue por revisar, con todo lo que le sigue.
   */
  async resend(refused: readonly Refused[]): Promise<void> {
    for (const entry of refused) {
      const state = this.visible();
      // Una entrada es de quien la registró, no de quien la vuelve a mandar.
      const staffMemberId =
        entry.command.type === 'attendance.mark'
          ? entry.command.staffMemberId
          : this.session.person()?.id;
      if (state === null || staffMemberId === undefined) {
        throw new AppProblem(OFFLINE.code, OFFLINE.message);
      }

      await this.push(state, [{ ...entry.command, commandId: crypto.randomUUID(), staffMemberId }]);
      await this.dismiss([entry]);
    }
  }

  /** Alguien ya lo vio y decidió no mandarlo. */
  async dismiss(refused: readonly Refused[]): Promise<void> {
    const ids = new Set(refused.map(({ command }) => command.commandId));
    this.refusedChanges.update((all) => all.filter(({ command }) => !ids.has(command.commandId)));
    await this.vault.save({ reviewed: Array.from(ids) });
  }

  private get revision(): number {
    return this.confirmed()?.revision ?? -1;
  }

  /** Otro equipo, quizá de otra tienda: nada de lo anterior sirve. */
  private forget(deviceId: string): void {
    this.deviceId = deviceId;
    this.confirmed.set(null);
    this.pending.set([]);
    this.refusedChanges.set([]);
    this.signals.set({ kitchenSeenAt: null, otherCounters: [], clockOffset: 0 });
    this.show();
    this.log.open(deviceId);
  }

  private restore(saved: SavedShop): void {
    const mine = new Set(this.pending().map((entry) => entry.command.commandId));
    this.pending.update((pending) => [
      ...saved.pending.filter((entry) => !mine.has(entry.command.commandId)),
      ...pending,
    ]);
    this.refusedChanges.set(saved.refused);
    if (saved.signals) {
      this.signals.set(saved.signals);
    }

    if (saved.state) {
      this.confirmed.set(complete(saved.state));
    }

    this.current.set(Date.now() + this.signals().clockOffset);
    this.isCatchingUp.set(this.worksOffline && this.unsent() > 0);
    this.show();
  }

  private listen(): void {
    const ping = (): void => void this.ping();
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') {
        ping();
      }
    };
    const timer = setInterval(ping, PING_MS);
    window.addEventListener('online', ping);
    window.addEventListener('offline', ping);
    document.addEventListener('visibilitychange', onVisible);
    const leave = this.live.connect((revision) => {
      if (revision === null || revision > this.revision) {
        void this.pull();
      }
    });
    this.disconnect = () => {
      clearInterval(timer);
      clearTimeout(this.secondPing);
      window.removeEventListener('online', ping);
      window.removeEventListener('offline', ping);
      document.removeEventListener('visibilitychange', onVisible);
      leave();
    };
  }

  /** Lo que de todos modos se rechazaría ni se manda: el motivo sale al instante. */
  private check(state: ShopState, commands: readonly Command[]): ShopState {
    let next = state;
    for (const command of commands) {
      const outcome = applyCommand(next, command, this.role());
      if (outcome.rejection !== null) {
        throw new AppProblem(outcome.rejection, REJECTIONS[outcome.rejection]);
      }

      next = outcome.state;
    }

    return next;
  }

  private async push(
    state: ShopState,
    commands: readonly Command[],
  ): Promise<readonly CommandResult[]> {
    this.visible.set(this.check(state, commands));
    const answers = Promise.all(commands.map((command) => this.answerTo(command)));
    // El motivo se lanza más abajo, donde lo espera la pantalla.
    answers.catch(() => undefined);
    const entries = commands.map((command): Pending => ({ command, revision: null }));
    this.pending.update((pending) => [...pending, ...entries]);
    try {
      await this.vault.save({ pending: entries });
    } catch {
      const problem = new AppProblem('not_saved', 'No se pudo guardar. Intenta de nuevo.');
      this.drop(commands, problem);
      throw problem;
    }

    void this.exchange();
    const results = await (this.worksOffline ? this.answerSoon(commands, answers) : answers);
    const refused = results.find((result) => !wasApplied(result));
    if (refused) {
      throw new AppProblem(refused.code ?? 'rejected', refused.reason ?? 'No se pudo guardar');
    }

    return results;
  }

  private answerTo({ commandId }: Command): Promise<CommandResult> {
    return new Promise((resolve, reject) => {
      this.waiting.set(commandId, { resolve, reject });
    });
  }

  /** Ya está guardado en la tableta: si la API tarda, se sigue vendiendo con lo que se calculó aquí. */
  private async answerSoon(
    commands: readonly Command[],
    answers: Promise<readonly CommandResult[]>,
  ): Promise<readonly CommandResult[]> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(
        () => {
          resolve(null);
        },
        this.connected() ? ANSWER_MS : 0,
      );
    });
    const results = await Promise.race([answers, late]);
    clearTimeout(timer);
    if (results !== null) {
      return results;
    }

    commands.forEach((command) => this.waiting.delete(command.commandId));
    this.isCatchingUp.set(this.unsent() > 0);
    return commands.map((command) => ({
      commandId: command.commandId,
      status: 'applied',
      originalStatus: null,
      revision: null,
      folio: takesNumber(command) ? command.payload.folio : null,
      code: null,
      reason: null,
    }));
  }

  /** Primero manda lo de aquí y luego pide lo que cambió. */
  private async exchange(): Promise<void> {
    await this.flush();
    await this.pull();
  }

  /** Vacía lo pendiente, sin rendirse. Solo hay un envío a la vez: así todo llega en orden. */
  private flush(): Promise<void> {
    if (this.flushing === null && this.nextBatch().length > 0) {
      this.flushing = this.sendAll();
    }

    return this.flushing ?? Promise.resolve();
  }

  private nextBatch(size = MAX_BATCH): readonly Command[] {
    return this.pending()
      .filter((entry) => entry.revision === null)
      .slice(0, size)
      .map((entry) => entry.command);
  }

  private async sendAll(): Promise<void> {
    const deviceId = this.deviceId;
    let failed = 0;
    let size = MAX_BATCH;
    try {
      for (let batch = this.nextBatch(); batch.length > 0; batch = this.nextBatch(size)) {
        try {
          await this.deliver(batch);
          failed = 0;
        } catch (error: unknown) {
          // Lo que no se puede repetir ya salió de la fila.
          if (this.canRetry(error)) {
            const next = failed > 0 ? await this.unblock(batch, error) : null;
            if (next === null) {
              await this.wait(RETRY_MS[Math.min(failed, RETRY_MS.length - 1)]);
              failed++;
            } else {
              size = next;
            }
          }
        }

        // Mientras se esperaba, esta tableta pudo pasar a otra tienda.
        if (deviceId !== this.session.device()?.id) {
          return;
        }
      }

      if (this.isCatchingUp()) {
        this.isCatchingUp.set(false);
        this.notices.show('Todo al corriente');
      }
    } finally {
      this.flushing = null;
    }
  }

  /**
   * Hay internet y aun así un envío no pasa: el filtro que cuida al servidor confundió algo escrito con un ataque. Aquí
   * se ve igual que una falla de red, y repetirlo tal cual detendría todo lo que sigue. Se busca cuál es y se manda sin
   * signos, con su mismo identificador: la venta no se pierde ni se repite.
   * @returns De cuántos en cuántos seguir, o nulo si solo queda esperar.
   */
  private async unblock(batch: readonly Command[], error: unknown): Promise<number | null> {
    if (
      !(error instanceof HttpErrorResponse) ||
      error.status !== 0 ||
      !(await this.isReachable())
    ) {
      return null;
    }

    if (batch.length > 1) {
      return 1;
    }

    const [blocked] = batch;
    const command = withoutSigns(blocked);
    // Mientras se preguntaba, esta tableta pudo pasar a otra tienda.
    if (command === blocked || !this.pending().some((entry) => entry.command === blocked)) {
      return null;
    }

    const changed: Pending = { command, revision: null };
    this.pending.update((pending) =>
      pending.map((entry) => (entry.command === blocked ? changed : entry)),
    );
    this.show();
    this.keep({ pending: [changed] });
    this.notices.warn('Quitamos signos raros de un texto para poder guardarlo');
    return MAX_BATCH;
  }

  private async isReachable(): Promise<boolean> {
    try {
      await firstValueFrom(this.http.get<Ping>('/api/device/ping', { timeout: PING_TIMEOUT_MS }));
      this.noteSuccess();
      return true;
    } catch {
      return false;
    }
  }

  /** Lo que quedó de antes, con un solo intento: si no se puede, la pantalla lo dice. */
  private async sendOnce(): Promise<void> {
    while (this.flushing === null) {
      const batch = this.nextBatch();
      if (batch.length === 0) {
        return;
      }

      await this.deliver(batch);
    }
  }

  private async deliver(commands: readonly Command[]): Promise<void> {
    let results: readonly CommandResult[];
    try {
      const answer = await firstValueFrom(
        this.http.post<CommandBatchResult>(
          '/api/device/commands',
          { commands },
          { timeout: SEND_TIMEOUT_MS },
        ),
      );
      results = answer.results;
      this.noteSuccess();
    } catch (error: unknown) {
      if (isTemporary(error)) {
        this.noteFailure();
      }

      if (this.canRetry(error)) {
        throw error;
      }

      if (commands.length > 1 && this.worksOffline) {
        // Uno solo mal hecho no debe detener a los demás.
        for (const command of commands) {
          await this.deliver([command]);
        }

        return;
      }

      if (!this.worksOffline) {
        this.drop(commands, error);
        throw error;
      }

      const { code, message } = readProblem(error);
      results = commands.map(({ commandId }) => refusal(commandId, code, message));
    }

    this.settle(results);
  }

  /** En la app instalada nada se da por perdido, salvo lo que la API dice que no entiende. */
  private canRetry(error: unknown): boolean {
    return isTemporary(error) || (this.worksOffline && !isMalformed(error));
  }

  private settle(results: readonly CommandResult[]): void {
    const answers = new Map(results.map((result) => [result.commandId, result]));
    const answered: Pending[] = [];
    const refused: Refused[] = [];
    const settled: string[] = [];
    const pending = this.pending().flatMap((entry) => {
      const { command } = entry;
      const result = answers.get(command.commandId);
      if (!result || entry.revision !== null) {
        return [entry];
      }

      if (wasApplied(result)) {
        const next = { command: withFolio(command, result.folio), revision: result.revision ?? 0 };
        answered.push(next);
        this.warnIfRenumbered(command, next.command);
        return [next];
      }

      settled.push(command.commandId);
      if (!this.waiting.has(command.commandId)) {
        const reason = result.reason ?? 'No se pudo guardar';
        refused.push({ command, code: result.code ?? 'rejected', reason });
      }

      return [];
    });
    this.pending.set(pending);
    this.show();
    this.noteRefused(refused);
    this.keep({ pending: answered, settled, refused: this.worksOffline ? refused : [] });
    for (const result of results) {
      this.waiting.get(result.commandId)?.resolve(result);
      this.waiting.delete(result.commandId);
    }
  }

  private noteRefused(refused: readonly Refused[]): void {
    const first = refused.at(0);
    if (!first) {
      return;
    }

    if (this.worksOffline) {
      this.refusedChanges.update((all) => [...all, ...refused]);
      this.notices.warn('Algo no se guardó. Está en Por revisar.');
    } else {
      this.notices.warn(`Algo no se guardó. ${first.reason}`);
    }
  }

  /** El cliente ya oyó un número. Si otro mostrador lo ganó, hay que decírselo. */
  private warnIfRenumbered(before: Command, after: Command): void {
    if (
      before !== after &&
      takesNumber(before) &&
      takesNumber(after) &&
      !this.waiting.has(before.commandId)
    ) {
      const [old, now] = [before, after].map(({ payload: { folio, folioLetter = null } }) =>
        orderNumber({ folio, folioLetter }),
      );
      this.notices.warn(`El pedido ${old} ahora es el ${now}`);
    }
  }

  private drop(commands: readonly Command[], error: unknown): void {
    const ids = new Set(commands.map((command) => command.commandId));
    this.pending.update((pending) => pending.filter(({ command }) => !ids.has(command.commandId)));
    this.show();
    this.keep({ settled: Array.from(ids) });
    for (const id of ids) {
      this.waiting.get(id)?.reject(error);
      this.waiting.delete(id);
    }
  }

  /**
   * Guarda sin hacer esperar. Si falla no se pierde nada: lo que quede de más se vuelve a mandar con el mismo commandId y
   * lo que falte se vuelve a pedir.
   */
  private keep(change: Parameters<ShopVault['save']>[0]): void {
    this.vault.save(change).catch(() => undefined);
  }

  /** Vuelve a calcular lo que se ve. */
  private show(): void {
    const confirmed = this.confirmed();
    this.visible.set(
      confirmed &&
        this.pending().reduce(
          (state, { command }) => applyCommand(state, command, this.role()).state,
          confirmed,
        ),
    );
  }

  private accept(state: ShopState): void {
    const included = this.pending().filter(
      (entry) => entry.revision !== null && entry.revision <= state.revision,
    );
    this.confirmed.set(state);
    this.pending.update((pending) => pending.filter((entry) => !included.includes(entry)));
    this.show();
    this.keep({ state, settled: included.map(({ command }) => command.commandId) });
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
        this.http.get<ShopChanges>(`/api/device/changes?since=${String(before.revision)}`, {
          timeout: READ_TIMEOUT_MS,
        }),
      );
      next = mergeChanges(before, complete(changes));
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
    await this.flushing;
    if (this.confirmed() !== before) {
      this.pullAgain = this.confirmed() !== null;
      return;
    }

    this.accept(next);
  }

  private async readSnapshot(): Promise<ShopState> {
    const state = await firstValueFrom(
      this.http.get<ShopState>('/api/device/snapshot', { timeout: READ_TIMEOUT_MS }),
    );
    return complete(state);
  }

  private async ping(): Promise<void> {
    if (this.pinging) {
      return;
    }

    this.pinging = true;
    clearTimeout(this.secondPing);
    const sentAt = Date.now();
    try {
      const answer = await firstValueFrom(
        this.http.get<Ping>('/api/device/ping', { timeout: PING_TIMEOUT_MS }),
      );
      this.hear(answer, Date.parse(answer.serverTime) - (sentAt + Date.now()) / 2);
      const wasOffline = !this.connected();
      this.noteSuccess();
      this.retryNow();
      if (this.confirmed() !== null) {
        void this.catchUp(wasOffline || answer.revision > this.revision);
      }
    } catch (error: unknown) {
      if (isTemporary(error)) {
        this.noteFailure();
        if (this.connected() && this.disconnect !== null) {
          // Para no esperar otros 10 segundos a saber si de verdad se fue el internet.
          this.secondPing = setTimeout(() => void this.ping(), SECOND_PING_MS);
        }
      }
    } finally {
      this.pinging = false;
    }

    this.current.set(Date.now() + this.signals().clockOffset);
  }

  private hear({ kitchenSeenAt, otherCounters }: Ping, clockOffset: number): void {
    const before = this.signals();
    const signals = { kitchenSeenAt, otherCounters, clockOffset };
    this.signals.set(signals);
    // Cambia en cada señal: solo se guarda lo que haría falta al arrancar sin internet.
    if (
      (before.kitchenSeenAt === null) !== (kitchenSeenAt === null) ||
      namesOf(before) !== namesOf(signals) ||
      Math.abs(before.clockOffset - clockOffset) > CLOCK_DRIFT_MS
    ) {
      this.keep({ signals });
    }
  }

  /** Lo de aquí va primero. Ya con todo entregado se aclara quién tiene la tableta. */
  private async catchUp(changed: boolean): Promise<void> {
    await this.flush();
    if (changed) {
      await this.pull();
    }

    await this.session.catchUp();
  }

  private noteSuccess(): void {
    this.failures = 0;
    void this.log.noteBack(this.now(), this.unsent());
    if (!this.connected()) {
      this.connected.set(true);
      this.isCatchingUp.set(this.worksOffline && this.unsent() > 0);
    }
  }

  private noteFailure(): void {
    if (this.failures === 0) {
      this.firstFailureAt = this.now();
    }

    this.failures++;
    if (this.failures >= FAILURES_TO_BE_OFFLINE && this.connected()) {
      this.connected.set(false);
      this.log.noteLost(this.firstFailureAt);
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

/** La API no entendió lo que se mandó. Repetirlo no cambia nada. */
function isMalformed(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 400 || error.status === 413);
}

function wasApplied(result: CommandResult): boolean {
  return result.status === 'applied' || result.originalStatus === 'applied';
}

function refusal(commandId: string, code: string, reason: string): CommandResult {
  return {
    commandId,
    status: 'rejected',
    originalStatus: null,
    revision: null,
    folio: null,
    code,
    reason,
  };
}

/** Los dos cambios de los que nace un pedido. */
type NumberedCommand = Extract<Command, { readonly type: 'order.create' | 'pickup.accept' }>;

const takesNumber = (command: Command): command is NumberedCommand =>
  command.type === 'order.create' || command.type === 'pickup.accept';

/** Si otro mostrador ganó el número, la API asignó el siguiente. */
function withFolio(command: Command, folio: number | null): Command {
  if (folio === null || !takesNumber(command) || folio === command.payload.folio) {
    return command;
  }

  return command.type === 'order.create'
    ? { ...command, payload: { ...command.payload, folio } }
    : { ...command, payload: { ...command.payload, folio } };
}

function namesOf({ otherCounters }: Signals): string {
  return otherCounters.map((counter) => `${counter.id} ${counter.name}`).join();
}
