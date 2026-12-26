import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { applyCommand, Command, CommandResult, DeviceRole, ShopState } from 'shared';
import example from '../../../../../../rules/shop.json';

/** La tienda de ejemplo que usan los casos compartidos con la API. */
export const EXAMPLE_SHOP = example.state as unknown as ShopState;
export const PIN = '1234';

/**
 * El servidor de una pantalla, en memoria. Decide con las reglas compartidas, que ya se prueban contra la API de verdad, y
 * como ella nunca aplica dos veces el mismo commandId.
 */
export class FakeShop {
  readonly received: Command[] = [];
  readonly paths: string[] = [];
  kitchenSeenAt: string | null = null;

  /** Qué pasa con cada llamada: "lost" la aplica pero la respuesta no llega. */
  network: 'ok' | 'down' | 'lost' = 'ok';
  private readonly results = new Map<string, CommandResult>();

  constructor(
    private readonly http: HttpTestingController,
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
        command.type === 'order.create'
          ? (state.orders.find((order) => order.id === command.payload.orderId)?.folio ?? null)
          : null,
      code: rejection,
      reason: rejection,
    };
    this.results.set(command.commandId, result);
    return result;
  }

  private answer(call: TestRequest): void {
    const path = new URL(call.request.url, 'https://api.ejemplo.test').pathname;
    this.paths.push(path);
    if (this.network === 'down') {
      call.error(new ProgressEvent('error'));
      return;
    }

    const body = this.read(path, call.request.body);
    if (this.network === 'lost') {
      call.error(new ProgressEvent('error'));
    } else if (body === 'wrong_pin') {
      call.flush(
        { code: body, title: 'PIN incorrecto' },
        { status: 401, statusText: 'Unauthorized' },
      );
    } else {
      call.flush(body);
    }
  }

  private read(path: string, body: unknown): object | string | null {
    const serverTime = new Date().toISOString();
    switch (path) {
      case '/api/device/ping':
        return { serverTime, revision: this.state.revision, kitchenSeenAt: this.kitchenSeenAt };
      case '/api/device/snapshot':
      case '/api/device/changes':
        return { ...(this.role === 'kitchen' ? withoutMoney(this.state) : this.state), serverTime };
      case '/api/device/commands': {
        const { commands } = body as { commands: readonly Command[] };
        const results = commands.map((command) => this.apply(command));
        return { serverTime, revision: this.state.revision, results };
      }
      case '/api/auth/confirm':
        return (body as { pin?: string }).pin === PIN ? null : 'wrong_pin';
      case '/api/device/orders/pedido/history':
        return [
          {
            id: 'uno',
            at: '2026-12-27T01:10:00Z',
            person: 'Caro',
            device: 'Barra',
            summary: '1 producto por $40. Cobró $40 en efectivo',
          },
        ];
      default:
        throw new Error(`La prueba no esperaba ${path}`);
    }
  }
}

/** A cocina la API no le manda nada de dinero. */
function withoutMoney(state: ShopState): ShopState {
  return {
    ...state,
    day: state.day && { ...state.day, openingCash: null, movements: null },
    lastDay: null,
    orders: state.orders.map((order) => ({
      ...order,
      publicToken: null,
      total: null,
      balance: null,
      payments: null,
    })),
  };
}
