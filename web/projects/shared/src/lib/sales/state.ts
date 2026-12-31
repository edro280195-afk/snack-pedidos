import { Permission, StaffRole } from '../access/roles';

/**
 * Lo que la API entrega en "snapshot" y "changes". La tableta guarda este mismo estado y le aplica sus propios cambios
 * mientras no hay internet. Lo que una pantalla no debe ver llega vacío.
 */
export interface ShopState {
  readonly revision: number;
  readonly business: Business;
  readonly people: readonly Person[];
  readonly catalog: Catalog;
  readonly day: SalesDay | null;
  readonly lastDay: ClosedDay | null;
  readonly orders: readonly Order[];
  /** Insumos que se están acabando y nadie ha contestado. Los calcula la API. */
  readonly stockAlerts: readonly StockAlert[];
  /** A quién se le puede pagar con dinero de la caja. */
  readonly suppliers: readonly ShopSupplier[];
  /** Dinero que salió para comprar y nadie ha dicho en qué se gastó, aunque sea de otro día. */
  readonly pendingPurchases: readonly PendingPurchase[];
  /** Lo que mandaron desde la app y falta contestar. */
  readonly pickups: readonly Pickup[];
}

/** Lo que alguien ordenó desde la app. No es un pedido hasta que se acepta; entonces nace con este mismo identificador. */
export interface Pickup {
  readonly id: string;
  readonly customerName: string | null;
  /** Para confirmarlo antes de prepararlo. */
  readonly phone: string | null;
  /** Cuántos ha recogido ya en esta tienda con ese teléfono. */
  readonly collected: number;
  readonly total: number;
  readonly createdAt: string;
  /** Si nadie lo contesta antes, se cancela solo. */
  readonly expiresAt: string;
  readonly publicToken: string;
  readonly items: readonly PickupItem[];
}

export interface PickupItem {
  readonly id: string;
  readonly productId: string;
  readonly categoryId: string;
  readonly productName: string;
  readonly photoId: string | null;
  readonly unitPrice: number;
  readonly options: readonly ItemOption[];
}

/** Viene a surtir, o es una tienda a donde se va. */
export type SupplierKind = 'visits' | 'store';

export interface ShopSupplier {
  readonly id: string;
  readonly name: string;
  readonly kind: SupplierKind;
}

export interface PendingPurchase {
  /** La salida de dinero. */
  readonly movementId: string;
  readonly supplierId: string | null;
  readonly reason: string;
  /** Lo que falta explicar o, si ya se anotó la compra, lo que falta regresar. */
  readonly left: number;
  /** Ya se sabe qué se compró: solo falta recibir lo que sobró. */
  readonly isBought: boolean;
  readonly staffMemberId: string;
  readonly createdAt: string;
}

/** El menú solo viaja cuando cambió. */
export interface ShopChanges extends Omit<ShopState, 'catalog'> {
  readonly serverTime: string;
  readonly catalog: Catalog | null;
}

export type PlanStatus = 'practice' | 'trial' | 'active' | 'past_due' | 'suspended';

export interface Business {
  readonly name: string;
  readonly slug: string;
  readonly timezone: string;
  readonly lateMinutes: number;
  readonly showNamesOnTv: boolean;
  readonly allowCustomerAddons: boolean;
  readonly pinEnabled: boolean;
  readonly planStatus: PlanStatus;
  /** Carpeta de las fotos. La de un producto es "(carpeta)/(photoId)-320.webp". */
  readonly photosUrl: string;
}

export interface Person {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly role: StaffRole;
  readonly hasPin: boolean;
  readonly permissions: readonly Permission[];
  readonly checkedInAt: string | null;
  /** Cambia con su PIN o su contraseña. Dice si lo que la tableta recuerda de esa persona todavía sirve. */
  readonly accessStamp: string | null;
}

export interface Catalog {
  readonly categories: readonly Category[];
  readonly products: readonly Product[];
  readonly optionGroups: readonly OptionGroup[];
}

export interface Category {
  readonly id: string;
  readonly name: string;
  readonly artKey: string;
}

export interface Product {
  readonly id: string;
  readonly categoryId: string;
  readonly name: string;
  readonly basePrice: number;
  readonly photoId: string | null;
  /** Para mostrar mientras la foto carga. */
  readonly photoColor: string | null;
  readonly available: boolean;
  readonly optionGroupIds: readonly string[];
}

export type OptionGroupKind = 'choice' | 'extra' | 'remove';

export interface OptionGroup {
  readonly id: string;
  readonly name: string;
  readonly kind: OptionGroupKind;
  readonly minSelect: number;
  readonly maxSelect: number;
  readonly options: readonly Option[];
}

export interface Option {
  readonly id: string;
  readonly name: string;
  readonly priceDelta: number;
  readonly isDefault: boolean;
}

export interface SalesDay {
  readonly id: string;
  /** Fecha del día de venta, sin hora: "2026-12-20". */
  readonly labelDate: string;
  readonly sequence: number;
  readonly openedAt: string;
  readonly openedBy: string;
  readonly isPractice: boolean;
  readonly openingCash: number | null;
  readonly movements: readonly CashMovement[] | null;
}

export interface CashMovement {
  readonly id: string;
  readonly kind: 'in' | 'out';
  readonly reason: string;
  readonly amount: number;
  readonly staffMemberId: string;
  readonly createdAt: string;
}

export interface ClosedDay {
  readonly id: string;
  readonly labelDate: string;
  readonly sequence: number;
  readonly closedAt: string;
  readonly leftForNext: number;
  readonly totals: ClosedDayTotals | null;
}

export interface ClosedDayTotals {
  readonly expectedCash: number;
  readonly countedCash: number;
  readonly expectedCard: number;
  readonly countedCard: number;
  readonly expectedTransfer: number;
  readonly countedTransfer: number;
  readonly differenceReason: string | null;
}

export type OrderStatus = 'open' | 'ready' | 'delivered' | 'cancelled';
export type RequestState = 'none' | 'pending' | 'accepted' | 'rejected';
export type PaymentKind = 'payment' | 'refund';
export type PaymentMethod = 'cash' | 'card' | 'transfer';

export interface Order {
  readonly id: string;
  readonly salesDayId: string;
  readonly folio: number;
  /** La del mostrador que lo tomó sin internet, si había más de uno. */
  readonly folioLetter: string | null;
  readonly customerName: string | null;
  readonly status: OrderStatus;
  readonly publicToken: string | null;
  readonly revision: number;
  readonly isPractice: boolean;
  readonly createdBy: string;
  readonly createdAt: string;
  /** Quién lo armó: el mostrador, o el cliente desde la app. */
  readonly source: 'counter' | 'customer';
  /** A qué hora se le dijo al cliente que estaría. Solo en los de la app. */
  readonly promisedAt: string | null;
  /** El de quien lo ordenó desde la app, hasta el corte. Solo en el mostrador. */
  readonly phone: string | null;
  readonly firstDoneAt: string | null;
  readonly readyAt: string | null;
  readonly deliveredAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly items: readonly OrderItem[];
  readonly total: number | null;
  /** Positivo: falta cobrar. Negativo: hay que devolver. */
  readonly balance: number | null;
  readonly payments: readonly Payment[] | null;
  /** El cliente pidió que le avisaran y no se pudo: hay que llamarlo. Solo lo sabe el servidor. */
  readonly noticeFailed: boolean;
}

export interface OrderItem {
  readonly id: string;
  readonly productId: string;
  readonly categoryId: string;
  readonly productName: string;
  readonly photoId: string | null;
  readonly unitPrice: number;
  readonly source: 'counter' | 'customer';
  readonly addedLater: boolean;
  readonly requestState: RequestState;
  readonly rejectReason: string | null;
  readonly createdAt: string;
  readonly changedAt: string | null;
  readonly previousSummary: string | null;
  readonly doneAt: string | null;
  readonly doneChangedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly cancelSeenAt: string | null;
  readonly options: readonly ItemOption[];
}

export interface ItemOption {
  readonly optionItemId: string;
  readonly name: string;
  readonly kind: OptionGroupKind;
  readonly priceDelta: number;
}

export interface Payment {
  readonly id: string;
  readonly salesDayId: string;
  readonly kind: PaymentKind;
  readonly method: PaymentMethod;
  readonly amount: number;
  readonly tendered: number | null;
  readonly changeGiven: number | null;
  readonly verifiedAt: string | null;
  readonly voidedAt: string | null;
  readonly staffMemberId: string;
  readonly createdAt: string;
}

export type SupplyUnit = 'piece' | 'gram' | 'milliliter';

/** Cómo se mide un insumo y, si se compra en bolsa o en caja, cuánto trae. */
export interface SupplyMeasure {
  readonly unit: SupplyUnit;
  readonly purchaseUnitName: string | null;
  readonly purchaseUnitQuantity: number | null;
}

/** "Quedan unas 8 piezas. ¿Es cierto?" */
export interface StockAlert extends SupplyMeasure {
  readonly id: string;
  readonly supplyId: string;
  readonly name: string;
  readonly level: 'low' | 'out';
  readonly estimated: number;
  /** De eso, lo que ya necesitan los pedidos que faltan de preparar. */
  readonly reserved: number;
  /** Los que lo llevan, si ya se terminó. */
  readonly productIds: readonly string[];
}
