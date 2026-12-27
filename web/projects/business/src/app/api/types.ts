import type { DeviceRole, OptionGroupKind, Permission, StaffRole } from 'shared';

/** Contrato con la API. Los nombres coinciden con los registros de C#. */
export type { DeviceRole, OptionGroupKind, Permission, StaffRole };

export interface MeBusiness {
  readonly name: string;
  readonly slug: string;
  readonly timezone: string;
  readonly pinEnabled: boolean;
}

export interface MeDevice {
  readonly id: string;
  readonly name: string;
  readonly role: DeviceRole;
  /** Solo en un mostrador: va junto al número de los pedidos que toma sin internet. */
  readonly letter: string | null;
}

export interface MePerson {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly role: StaffRole;
  readonly signedInWith: 'password' | 'pin';
  readonly hasUser: boolean;
  readonly hasPin: boolean;
  readonly mustChangePassword: boolean;
  readonly permissions: readonly Permission[];
}

export interface Me {
  readonly business: MeBusiness | null;
  readonly device: MeDevice | null;
  readonly person: MePerson | null;
}

export interface BusinessOption {
  readonly id: string;
  readonly name: string;
}

export interface DevicePerson {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly hasPin: boolean;
}

export interface PairingStarted {
  readonly id: string;
  readonly code: string;
  readonly secret: string;
  readonly expiresAt: string;
}

export interface StaffListItem {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly role: StaffRole;
  readonly active: boolean;
  readonly username: string | null;
  readonly hasPin: boolean;
  readonly hasTemporaryPassword: boolean;
  /** Solo dice algo de quien trabaja en caja: el dueño y el encargado siempre pueden. */
  readonly canRunSalesDay: boolean;
  readonly isMe: boolean;
}

export interface DeviceListItem {
  readonly id: string;
  readonly name: string;
  readonly role: DeviceRole;
  readonly lastSeenAt: string | null;
  readonly isThisDevice: boolean;
}

export interface BusinessSettings {
  readonly name: string;
  readonly pinEnabled: boolean;
  readonly cashierCanRefund: boolean;
  readonly cashierSeesDifference: boolean;
  /** Desde la página de su pedido. */
  readonly allowCustomerAddons: boolean;
}

/** Todo el menú, incluido lo que ya no se ofrece. */
export interface AdminCatalog {
  readonly photosUrl: string;
  readonly categories: readonly AdminCategory[];
  readonly products: readonly AdminProduct[];
  readonly optionGroups: readonly AdminOptionGroup[];
}

export interface SaveCategory {
  readonly name: string;
  readonly artKey: string;
  readonly active: boolean;
}

export interface AdminCategory extends SaveCategory {
  readonly id: string;
}

export interface SaveProduct {
  readonly categoryId: string;
  readonly name: string;
  readonly basePrice: number;
  readonly photoId: string | null;
  readonly available: boolean;
  readonly active: boolean;
  readonly optionGroupIds: readonly string[];
}

export interface AdminProduct extends SaveProduct {
  readonly id: string;
  readonly photoColor: string | null;
}

export interface SaveOption {
  readonly id: string | null;
  readonly name: string;
  readonly priceDelta: number;
  readonly isDefault: boolean;
}

export interface SaveOptionGroup {
  readonly name: string;
  readonly kind: OptionGroupKind;
  readonly maxSelect: number;
  readonly active: boolean;
  readonly options: readonly SaveOption[];
}

export interface AdminOptionGroup extends SaveOptionGroup {
  readonly id: string;
}

export interface PhotoStarted {
  readonly id: string;
  readonly uploadUrl: string;
}

export interface PhotoReady {
  readonly id: string;
  readonly color: string;
}

/** Un movimiento de un pedido, ya redactado por la API. */
export interface OrderHistoryEntry {
  readonly id: string;
  readonly at: string;
  readonly person: string | null;
  readonly device: string | null;
  readonly summary: string;
}

export type PaymentMethod = 'cash' | 'card' | 'transfer';

/** Cortes de un mes. Los meses vecinos son los más cercanos que sí tienen algo. */
export interface ClosingMonth {
  readonly open: ClosingSummary | null;
  readonly month: string | null;
  readonly previousMonth: string | null;
  readonly nextMonth: string | null;
  readonly closings: readonly ClosingSummary[];
}

export interface ClosingSummary {
  readonly id: string;
  readonly labelDate: string;
  readonly sequence: number;
  readonly isPractice: boolean;
  readonly openedAt: string;
  readonly openedBy: string;
  readonly closedAt: string | null;
  readonly closedBy: string | null;
  readonly collected: number;
  readonly difference: number | null;
}

export interface ClosingMoment {
  readonly at: string;
  readonly person: string;
  readonly device: string;
  readonly signedIn: boolean;
}

export interface ClosingDetail {
  readonly id: string;
  readonly labelDate: string;
  readonly sequence: number;
  readonly isPractice: boolean;
  readonly opened: ClosingMoment;
  readonly openingCash: number;
  readonly closed: ClosingMoment | null;
  readonly result: ClosingResult | null;
  readonly counts: readonly ClosingCount[];
  readonly movements: readonly ClosingMovement[];
  readonly byPerson: readonly CollectedBy[];
  readonly byDevice: readonly CollectedBy[];
  readonly payments: readonly ClosingPayment[];
}

export interface ClosingResult {
  readonly methods: readonly ClosingMethod[];
  readonly differenceReason: string | null;
  readonly leftForNext: number;
}

export interface ClosingMethod {
  readonly method: PaymentMethod;
  readonly expected: number;
  readonly counted: number;
}

export interface ClosingCount {
  readonly kind: 'opening' | 'closing';
  readonly attempt: number;
  readonly total: number;
  readonly lines: readonly { readonly denomination: number; readonly quantity: number }[];
}

export interface ClosingMovement {
  readonly id: string;
  readonly kind: 'in' | 'out';
  readonly reason: string;
  readonly amount: number;
  readonly person: string;
  readonly device: string;
  readonly signedIn: boolean;
  readonly createdAt: string;
}

export interface CollectedBy {
  readonly id: string;
  readonly name: string;
  readonly payments: number;
  readonly cash: number;
  readonly card: number;
  readonly transfer: number;
  readonly refunded: number;
}

export interface ClosingPayment {
  readonly id: string;
  readonly folio: number;
  readonly folioLetter: string | null;
  readonly orderDate: string | null;
  readonly customerName: string | null;
  readonly kind: 'payment' | 'refund';
  readonly method: PaymentMethod;
  readonly amount: number;
  readonly tendered: number | null;
  readonly changeGiven: number | null;
  readonly person: string;
  readonly device: string;
  readonly signedIn: boolean;
  readonly voidedAt: string | null;
  readonly createdAt: string;
}
