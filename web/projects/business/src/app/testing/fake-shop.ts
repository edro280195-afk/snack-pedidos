import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import {
  applyCommand,
  Command,
  CommandResult,
  DeviceRole,
  RejectionCode,
  REJECTIONS,
  ShopState,
  workedMinutes,
} from 'shared';
import {
  AttendanceKind,
  AttendanceReceipt,
  CountResult,
  Me,
  OrderHistoryEntry,
  SupplyShelf,
} from '../api/types';
import { OtherCounter } from '../shop/shop-vault';
import { device, me, person } from './people';
import example from '../../../../../../rules/shop.json';

/** La tienda de ejemplo que usan los casos compartidos con la API. */
export const EXAMPLE_SHOP = example.state as unknown as ShopState;
export const PIN = '1234';
export const PASSWORD = 'maiz-con-queso';
const UNAUTHORIZED = { status: 401, statusText: 'Unauthorized' };

/**
 * El servidor de una pantalla, en memoria. Decide con las reglas compartidas, que ya se prueban contra la API de verdad, y
 * como ella nunca aplica dos veces el mismo commandId.
 */
export class FakeShop {
  readonly received: Command[] = [];
  /** Cuántos cambios traía cada envío. */
  readonly batches: number[] = [];
  readonly paths: string[] = [];
  /** Los cortes de internet que reportó la pantalla. */
  readonly outages: {
    readonly id: string;
    readonly wentOfflineAt: string;
    readonly cameBackAt: string;
  }[] = [];
  kitchenSeenAt: string | null = null;
  otherCounters: readonly OtherCounter[] = [];

  /** Qué pasa con cada llamada: "lost" la aplica pero la respuesta no llega. */
  network: 'ok' | 'down' | 'lost' = 'ok';

  /** El pedido con un dato que la API no entiende. */
  malformed: string | null = null;

  /** Lo que un filtro delante de la API confunde con un ataque: ese envío no llega, y se ve como una falla de red. */
  filtered: RegExp | null = null;

  /** Los insumos que calcula la API. La tableta solo los enseña. */
  shelf: SupplyShelf = { supplies: [], suppliers: [], shoppingList: [] };
  /** Cómo queda un insumo después de contarlo. */
  counted: CountResult = { level: null, alertId: null, onShoppingList: false };
  /** Quién hizo qué en el pedido que se llama "pedido". */
  history: readonly OrderHistoryEntry[] = [
    {
      id: 'uno',
      at: '2026-12-27T01:10:00Z',
      person: 'Caro',
      device: 'Barra',
      summary: '1 producto por $40. Cobró $40 en efectivo',
    },
  ];
  /** Lo que se contó y lo que se contestó. */
  readonly stockCalls: { readonly path: string; readonly body: unknown }[] = [];

  /** A dónde llamar a esta tableta con la pantalla apagada. Nulo: Android ya no la deja avisar. */
  readonly alertCalls: (string | null)[] = [];
  /** Recibe pedidos por la app. */
  takesPickups = true;

  /** De quién es la sesión que el servidor tiene abierta en esta pantalla. */
  signedIn: string | null = null;

  /** El dueño quitó esta pantalla. */
  unlinked = false;
  private readonly results = new Map<string, CommandResult>();
  /** Lo último que registró cada quien. */
  private readonly receipts = new Map<string, AttendanceReceipt>();

  constructor(
    public http: HttpTestingController,
    public state: ShopState = EXAMPLE_SHOP,
    /** Desde qué pantalla se le habla. */
    private readonly role: DeviceRole = 'counter',
  ) {}

  /** Contesta todo lo que la app haya pedido. Regresa si había algo. */
  serve(): boolean {
    const calls = this.http.match(() => true);
    calls.forEach((call) => {
      this.answer(call);
    });
    return calls.length > 0;
  }

  /** Un cambio, de esta pantalla o de otra. */
  apply(command: Command, role: DeviceRole = this.role): CommandResult {
    const known = this.results.get(command.commandId);
    if (known) {
      return { ...known, status: 'duplicate', originalStatus: known.status as 'applied' };
    }

    this.received.push(command);
    const { state, rejection } = applyCommand(this.state, command, role);
    const revision = this.state.revision + (rejection === null ? 1 : 0);
    this.state = { ...state, revision };
    const result: CommandResult = {
      commandId: command.commandId,
      status: rejection === null ? 'applied' : 'rejected',
      originalStatus: null,
      revision: rejection === null ? revision : null,
      folio:
        command.type === 'order.create' || command.type === 'pickup.accept'
          ? (state.orders.find((order) => order.id === command.payload.orderId)?.folio ?? null)
          : null,
      code: rejection,
      reason: rejection && REJECTIONS[rejection],
    };
    this.results.set(command.commandId, result);
    return result;
  }

  private answer(call: TestRequest): void {
    const path = new URL(call.request.url, 'https://api.ejemplo.test').pathname;
    this.paths.push(path);
    if (
      this.network === 'down' ||
      this.filtered?.test(JSON.stringify(call.request.body)) === true
    ) {
      call.error(new ProgressEvent('error'));
      return;
    }

    if (this.unlinked) {
      call.flush({ code: 'device_not_linked', title: 'Vincula esta tableta' }, UNAUTHORIZED);
      return;
    }

    const body = this.read(path, call.request.body);
    if (this.network === 'lost') {
      call.error(new ProgressEvent('error'));
    } else if (body === 'malformed') {
      call.flush(
        { code: 'invalid', title: 'No se entendió' },
        { status: 400, statusText: 'Bad Request' },
      );
    } else if (body === 'wrong_pin') {
      call.flush({ code: body, title: 'PIN incorrecto' }, UNAUTHORIZED);
    } else if (typeof body === 'string') {
      call.flush(
        { code: body, title: REJECTIONS[body as RejectionCode] },
        { status: 409, statusText: 'Conflict' },
      );
    } else {
      call.flush(body);
    }
  }

  private whoIsHere(): Me {
    const known = this.state.people.find((one) => one.id === this.signedIn);
    return me({
      device: device(this.role),
      person: known
        ? person({
            id: known.id,
            name: known.name,
            role: known.role,
            permissions: known.permissions,
            signedInWith: 'pin',
          })
        : null,
    });
  }

  private markAttendance(
    { commandId, attendanceId, staffMemberId, kind, pin, password }: AttendanceCall,
    now: string,
  ): object | string {
    if (pin !== PIN && password !== PASSWORD) {
      return 'wrong_pin';
    }

    const checkInAt = this.state.people.find((one) => one.id === staffMemberId)?.checkedInAt;
    const { status, code } = this.apply({
      commandId,
      staffMemberId,
      occurredAt: now,
      type: 'attendance.mark',
      payload: { attendanceId, kind },
    });
    if (code !== null) {
      return code;
    }

    const before = this.receipts.get(staffMemberId);
    if (status === 'duplicate' && before) {
      return before;
    }

    const receipt =
      kind === 'in' || !checkInAt
        ? { checkInAt: now, checkOutAt: null, minutes: null }
        : { checkInAt, checkOutAt: now, minutes: workedMinutes(checkInAt, now) };
    this.receipts.set(staffMemberId, receipt);
    return receipt;
  }

  private read(path: string, body: unknown): object | string | null {
    if (path.endsWith('/count') || path.endsWith('/resolve')) {
      this.stockCalls.push({ path, body });
      return path.endsWith('/count') ? this.counted : null;
    }

    const serverTime = new Date().toISOString();
    switch (path) {
      case '/api/device/ping':
        return {
          serverTime,
          revision: this.state.revision,
          kitchenSeenAt: this.kitchenSeenAt,
          otherCounters: this.otherCounters,
        };
      case '/api/device/snapshot':
      case '/api/device/changes':
        return { ...(this.role === 'kitchen' ? withoutMoney(this.state) : this.state), serverTime };
      case '/api/device/commands': {
        const { commands } = body as { commands: readonly Command[] };
        if (
          commands.some(({ payload }) => 'orderId' in payload && payload.orderId === this.malformed)
        ) {
          return 'malformed';
        }

        this.batches.push(commands.length);
        const results = commands.map((command) => this.apply(command));
        return { serverTime, revision: this.state.revision, results };
      }
      case '/api/admin/supplies/shelf':
        return this.shelf;
      case '/api/device/connectivity':
        this.outages.push(...(body as { events: FakeShop['outages'] }).events);
        return null;
      case '/api/device/alerts': {
        const token = (body as { token: string } | null)?.token ?? null;
        this.alertCalls.push(token);
        return token === null ? { wanted: this.takesPickups } : { on: true };
      }
      case '/api/device/attendance':
        return this.markAttendance(body as AttendanceCall, serverTime);
      case '/api/auth/confirm':
        return (body as { pin?: string }).pin === PIN ? null : 'wrong_pin';
      case '/api/device/people':
        return this.state.people.filter((person) => person.hasPin);
      case '/api/auth/pin': {
        const { staffMemberId, pin } = body as { staffMemberId: string; pin: string };
        if (pin !== PIN) {
          return 'wrong_pin';
        }

        this.signedIn = staffMemberId;
        return null;
      }
      case '/api/auth/logout':
        this.signedIn = null;
        return null;
      case '/api/auth/me':
        return this.whoIsHere();
      case '/api/device/orders/pedido/history':
        return this.history;
      default:
        throw new Error(`La prueba no esperaba ${path}`);
    }
  }
}

interface AttendanceCall {
  readonly commandId: string;
  readonly attendanceId: string;
  readonly staffMemberId: string;
  readonly kind: AttendanceKind;
  readonly pin?: string;
  readonly password?: string;
}

/** A cocina la API no le manda nada de dinero. */
function withoutMoney(state: ShopState): ShopState {
  return {
    ...state,
    day: state.day && { ...state.day, openingCash: null, movements: null },
    lastDay: null,
    suppliers: [],
    pendingPurchases: [],
    pickups: [],
    orders: state.orders.map((order) => ({
      ...order,
      publicToken: null,
      total: null,
      balance: null,
      payments: null,
      noticeFailed: false,
    })),
  };
}
