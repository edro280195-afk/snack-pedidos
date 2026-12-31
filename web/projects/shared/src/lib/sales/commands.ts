import { DeviceRole, Permission } from '../access/roles';
import { PaymentKind, PaymentMethod } from './state';

export interface Purchase {
  readonly purchaseId: string;
  readonly supplierId?: string;
  readonly lines: readonly PurchaseLine[];
}

export interface PurchaseLine {
  readonly supplyId: string;
  /** En piezas, gramos o mililitros. */
  readonly quantity: number;
  /** Lo que costó todo el renglón. */
  readonly price: number;
}

/** La diferencia entre lo que se sacó y lo que se gastó. */
export interface CashAdjustment {
  readonly movementId: string;
  readonly reason: string;
  readonly amount: number;
}

export interface CashCountLine {
  readonly denomination: number;
  readonly quantity: number;
  /** 1 es el primer conteo del corte, el que se hizo sin ver lo esperado; 2, el último, que es el que vale. */
  readonly attempt?: number;
}

export interface ItemPayload {
  readonly itemId: string;
  readonly productId: string;
  readonly optionIds: readonly string[];
  readonly unitPrice: number;
}

export interface PaymentPayload {
  readonly paymentId: string;
  readonly method: PaymentMethod;
  readonly amount: number;
  readonly tendered?: number | null;
  readonly verified?: boolean;
}

interface OrderRef {
  readonly orderId: string;
}

interface ItemRef extends OrderRef {
  readonly itemId: string;
}

/** Los 22 cambios que existen y lo que lleva cada uno. No hay otra forma de modificar un pedido o la caja. */
export interface CommandPayloads {
  readonly 'day.open': {
    readonly salesDayId: string;
    readonly openingCash: number;
    readonly counts?: readonly CashCountLine[];
    /** La tableta abrió sin internet: si el plan está en pausa, ese día se respeta. */
    readonly offline?: boolean;
  };
  readonly 'day.close': {
    readonly salesDayId: string;
    readonly countedCash: number;
    readonly countedCard: number;
    readonly countedTransfer: number;
    readonly leftForNext: number;
    readonly differenceReason?: string | null;
    readonly counts?: readonly CashCountLine[];
    /** Se cerró sin internet: el servidor lo acepta y lo marca como no confirmado. */
    readonly offline?: boolean;
  };
  readonly 'cash.move': {
    readonly movementId: string;
    readonly kind: 'in' | 'out';
    readonly reason: string;
    readonly amount: number;
    /** Lo que se compró con ese dinero. La salida y la compra se guardan juntas o no se guarda ninguna. */
    readonly purchase?: Purchase;
    /** Se hizo sin internet: ese dinero ya salió, aunque para la API no alcance. */
    readonly offline?: boolean;
    /** A quién se le pagó, o la tienda a donde se va. */
    readonly supplierId?: string | null;
    /** Falta anotar qué se compró. Se completa con "cash.settle". */
    readonly needsPurchase?: boolean;
  };
  /**
   * En qué terminó el dinero que salió para comprar. Con compra, se gastó lo que costó. Sin compra ni ajuste, solo fue un
   * pago. Sin compra y con todo de regreso, no se compró nada. Si la compra ya se anotó en Administración, aquí solo se
   * recibe lo que sobró.
   */
  readonly 'cash.settle': {
    /** La salida que estaba pendiente. */
    readonly movementId: string;
    readonly purchase?: Purchase;
    /** Lo que sobró y entra a la caja, o lo que faltó y sale de ella, al centavo. */
    readonly adjustment?: CashAdjustment;
    readonly offline?: boolean;
  };
  readonly 'order.create': OrderRef & {
    /** El día que tenía abierto la tableta. Si ese ya se cerró o se unió a otro, la venta entra al que está abierto. */
    readonly salesDayId: string;
    readonly folio: number;
    /** Letra de la tableta, si lo tomó sin internet y hay más de un mostrador. */
    readonly folioLetter?: string | null;
    readonly publicToken: string;
    readonly customerName?: string | null;
    readonly items: readonly ItemPayload[];
    readonly payments?: readonly PaymentPayload[];
  };
  readonly 'order.addItems': OrderRef & {
    readonly items: readonly ItemPayload[];
    readonly payments?: readonly PaymentPayload[];
  };
  readonly 'order.deliver': OrderRef;
  readonly 'order.undoDeliver': OrderRef;
  readonly 'order.cancel': OrderRef & {
    readonly reason: string;
    /** No pasó por lo que pidió desde la app: ya no se le reciben pedidos a ese celular. */
    readonly blockCustomer?: boolean;
  };
  readonly 'order.undoCancel': OrderRef;
  readonly 'item.setDone': ItemRef & { readonly done: boolean };
  readonly 'item.update': ItemRef & {
    readonly optionIds: readonly string[];
    readonly unitPrice: number;
  };
  readonly 'item.cancel': ItemRef & { readonly reason?: string | null };
  readonly 'item.undoCancel': ItemRef;
  readonly 'item.ackCancel': ItemRef;
  readonly 'request.resolve': ItemRef & {
    readonly accepted: boolean;
    readonly reason?: string | null;
  };
  /** Acepta lo que alguien mandó desde la app. El pedido nace con el identificador de la solicitud. */
  readonly 'pickup.accept': OrderRef & {
    readonly folio: number;
    readonly folioLetter?: string | null;
    /** En cuánto queda. */
    readonly minutes: number;
  };
  readonly 'pickup.reject': OrderRef & {
    readonly reason: string;
    /** Era broma: ya no se le reciben pedidos a quien lo mandó. */
    readonly blockCustomer?: boolean;
  };
  readonly 'payment.add': OrderRef & PaymentPayload & { readonly kind: PaymentKind };
  readonly 'payment.verify': { readonly paymentId: string; readonly received: boolean };
  readonly 'product.setAvailable': { readonly productId: string; readonly available: boolean };
  readonly 'attendance.mark': {
    /** El de la entrada nueva. En una salida no se usa: cierra la que esté abierta. */
    readonly attendanceId: string;
    readonly kind: 'in' | 'out';
    /** La tableta revisó el PIN sin internet. */
    readonly offline?: boolean;
  };
}

export type CommandType = keyof CommandPayloads;

/** Un cambio tal como se manda. El negocio y el equipo no van aquí: salen de la credencial. */
export type Command = {
  readonly [Type in CommandType]: {
    readonly commandId: string;
    readonly type: Type;
    readonly staffMemberId: string;
    readonly occurredAt: string;
    readonly payload: CommandPayloads[Type];
  };
}[CommandType];

export interface CommandResult {
  readonly commandId: string;
  readonly status: 'applied' | 'duplicate' | 'rejected';
  /** En un repetido, cómo terminó la primera vez. */
  readonly originalStatus: 'applied' | 'rejected' | null;
  readonly revision: number | null;
  readonly folio: number | null;
  readonly code: string | null;
  readonly reason: string | null;
}

export interface CommandBatchResult {
  readonly serverTime: string;
  readonly revision: number;
  readonly results: readonly CommandResult[];
}

interface CommandRule {
  /** Vacío: cualquiera que trabaje en el negocio. */
  readonly permission: Permission | null;
  readonly devices: readonly DeviceRole[];
}

const counter = (permission: Permission): CommandRule => ({ permission, devices: ['counter'] });

/** Quién puede hacer cada cambio y desde qué pantallas. Igual que en la API: rules/commands.json los compara. */
export const COMMAND_RULES: Readonly<Record<CommandType, CommandRule>> = {
  'day.open': counter('run_sales_day'),
  'day.close': counter('run_sales_day'),
  'cash.move': counter('move_cash'),
  'cash.settle': counter('move_cash'),
  'order.create': counter('sell'),
  'order.addItems': counter('edit_orders'),
  'order.deliver': counter('sell'),
  'order.undoDeliver': counter('sell'),
  'order.cancel': counter('edit_orders'),
  'order.undoCancel': counter('edit_orders'),
  'item.setDone': { permission: 'prepare', devices: ['counter', 'kitchen'] },
  'item.update': counter('edit_orders'),
  'item.cancel': counter('edit_orders'),
  'item.undoCancel': counter('edit_orders'),
  'item.ackCancel': { permission: 'prepare', devices: ['counter', 'kitchen'] },
  'request.resolve': { permission: 'prepare', devices: ['counter', 'kitchen'] },
  'pickup.accept': counter('sell'),
  'pickup.reject': counter('sell'),
  'payment.add': counter('sell'),
  'payment.verify': counter('sell'),
  'product.setAvailable': {
    permission: 'count_supplies',
    devices: ['counter', 'kitchen', 'admin'],
  },
  'attendance.mark': { permission: null, devices: ['counter', 'kitchen', 'admin'] },
};
