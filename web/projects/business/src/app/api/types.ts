import type {
  DeviceRole,
  Opening,
  OptionGroupKind,
  Permission,
  PlanStatus,
  PurchaseLine,
  StaffRole,
  StockAlert,
  SupplierKind,
  SupplyMeasure,
  SupplyUnit,
} from 'shared';

/** Contrato con la API. Los nombres coinciden con los registros de C#. */
export type { DeviceRole, OptionGroupKind, Permission, StaffRole };

export interface MeBusiness {
  readonly name: string;
  readonly slug: string;
  readonly timezone: string;
  readonly pinEnabled: boolean;
  /** Todavía no toca "Empezar prueba". */
  readonly isPractice: boolean;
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
  readonly plan: MePlan | null;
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

/** Un permiso que alguien dio o quitó. */
export interface StaffChange {
  readonly id: string;
  readonly kind: 'added' | 'role' | 'sales_day_on' | 'sales_day_off' | 'access_on' | 'access_off';
  /** Solo cuando cambió de puesto. */
  readonly oldRole: StaffRole | null;
  /** El puesto con el que empezó o al que pasó. */
  readonly newRole: StaffRole | null;
  readonly by: string;
  readonly at: string;
}

export interface DeviceListItem {
  readonly id: string;
  readonly name: string;
  readonly role: DeviceRole;
  readonly lastSeenAt: string | null;
  readonly isThisDevice: boolean;
  /** Avisa de los pedidos de la app aunque tenga la pantalla apagada. */
  readonly alerts: boolean;
}

export interface BusinessSettings {
  readonly name: string;
  readonly pinEnabled: boolean;
  readonly cashierCanRefund: boolean;
  readonly cashierSeesDifference: boolean;
  /** Desde la página de su pedido. */
  readonly allowCustomerAddons: boolean;
  readonly showNamesOnTv: boolean;
  readonly logoId: string | null;
}

export interface SettingsView {
  readonly settings: BusinessSettings;
  /** Carpeta de sus fotos, donde está el logo. */
  readonly photosUrl: string;
}

/** Si la gente encuentra el negocio en Antojo Listo, o por qué no. */
export type StoreVisibility = 'visible' | 'off' | 'practice' | 'paused';

/** Lo que el dueño le enseña a cualquiera. */
export interface Storefront {
  readonly listed: boolean;
  readonly address: string;
  readonly state: string;
  readonly city: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly phone: string | null;
  /** Su foto de portada, si puso una. */
  readonly coverId: string | null;
  /** Se le puede ordenar desde la app y pasar a recoger. */
  readonly takesOrders: boolean;
}

/** Un celular del que ya no se reciben pedidos por la app. */
export interface BlockedCustomer {
  readonly id: string;
  /** Con el que ordenó la última vez. */
  readonly name: string | null;
  readonly blockedAt: string;
  readonly blockedBy: string | null;
}

export interface StorefrontView {
  /** Nulo si todavía no lo ha llenado. */
  readonly store: Storefront | null;
  readonly visibility: StoreVisibility;
  /** Su página en Antojo Listo. */
  readonly path: string;
  readonly states: readonly string[];
  /** Carpeta de sus fotos. */
  readonly photosUrl: string;
}

/** Todo lo que recibe la tele. Está a la vista de cualquiera: ni productos ni dinero. */
export interface TvState {
  readonly serverTime: string;
  readonly revision: number;
  readonly business: {
    readonly name: string;
    readonly logoUrl: string | null;
    readonly timezone: string;
    /** El horario que corre o el que sigue. */
    readonly opening: Opening | null;
  };
  /** Los pendientes y los listos, como fueron llegando. */
  readonly orders: readonly TvOrder[];
}

export interface TvOrder {
  readonly id: string;
  readonly folio: number;
  readonly folioLetter: string | null;
  /** Vacío si no lo dijo o si el negocio no quiere nombres en la tele. */
  readonly customerName: string | null;
  readonly status: 'open' | 'ready';
  readonly createdAt: string;
  readonly readyAt: string | null;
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
  /** Lo que cuesta hacerlo. Nulo si no lo han puesto. Solo se ve en Administración. */
  readonly cost: number | null;
  readonly photoId: string | null;
  /** Solo si se tocó: así no se borra el "Agotado" que otra pantalla acaba de marcar. */
  readonly available?: boolean;
  readonly active: boolean;
  readonly optionGroupIds: readonly string[];
}

export interface AdminProduct extends SaveProduct {
  readonly id: string;
  readonly available: boolean;
  readonly photoColor: string | null;
}

export interface SaveOption {
  readonly id: string | null;
  readonly name: string;
  readonly priceDelta: number;
  readonly isDefault: boolean;
  /** La opción de la que salió, al hacer una copia: así gasta los mismos insumos. */
  readonly copyOf?: string;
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
  readonly prices: readonly ClosingPrice[];
}

/** Un producto que no se cobró al precio del menú. */
export interface ClosingPrice {
  readonly id: string;
  readonly folio: number;
  readonly folioLetter: string | null;
  readonly customerName: string | null;
  readonly productName: string;
  readonly charged: number;
  readonly menuPrice: number;
  readonly person: string;
  readonly device: string | null;
  readonly createdAt: string;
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

/** Todo lo de insumos. Las cantidades siempre van en piezas, gramos o mililitros. */
export interface AdminSupplies {
  readonly supplies: readonly AdminSupply[];
  readonly productRecipes: readonly Recipe[];
  readonly optionRecipes: readonly Recipe[];
  readonly servings: readonly ProductServings[];
  readonly alerts: readonly StockAlert[];
  readonly suppliers: readonly AdminSupplier[];
  readonly shoppingList: readonly ShoppingItem[];
  readonly pendingPurchases: readonly AdminPendingPurchase[];
}

export interface AdminSupply extends ShelfSupply {
  readonly minStock: number;
  /** Lo que ya necesitan los pedidos que faltan de preparar. */
  readonly reserved: number;
  readonly level: 'low' | 'out' | null;
  readonly lastCountedAt: string | null;
  readonly active: boolean;
}

export interface SaveSupply extends SupplyMeasure {
  readonly name: string;
  readonly minStock: number;
  /** Cuánto hay hoy. Solo al agregarlo; después se cuenta. */
  readonly stock: number | null;
  readonly active: boolean;
}

/** Cuánto lleva un producto o una opción. */
export interface Recipe {
  readonly ownerId: string;
  readonly lines: readonly RecipeAmount[];
}

export interface RecipeAmount {
  readonly supplyId: string;
  readonly quantity: number;
}

/** Para cuántos alcanza, y el insumo que se acaba primero. */
export interface ProductServings {
  readonly productId: string;
  readonly count: number;
  readonly supplyId: string;
}

export interface AdminSupplier extends ShelfSupplier {
  readonly kind: SupplierKind;
  readonly address: string | null;
  /** Dónde queda en el mapa. Los dos o ninguno. */
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly note: string | null;
  readonly contactName: string | null;
  readonly phone: string | null;
  /** Días que viene o, si es una tienda, días que se acostumbra ir. 0 es domingo y 6 es sábado. */
  readonly visitDays: readonly number[];
  readonly active: boolean;
}

export interface SaveSupplier {
  readonly name: string;
  readonly kind: SupplierKind;
  readonly address: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly note: string | null;
  readonly contactName: string | null;
  readonly phone: string | null;
  readonly visitDays: readonly number[];
  readonly supplyIds: readonly string[];
  readonly active: boolean;
}

/** El último precio es de la bolsa o la caja; si se compra suelto, de una pieza, un kilo o un litro. */
export interface SuppliedItem {
  readonly supplyId: string;
  readonly lastPrice: number | null;
}

export interface ShoppingItem {
  readonly supplyId: string;
  readonly supplierId: string | null;
  readonly quantity: number | null;
}

/** Lo que ha pasado con un insumo desde que alguien lo contó. */
export interface SupplyHistory {
  readonly used: number;
  readonly wasted: number;
  readonly bought: number;
  readonly entries: readonly SupplyHistoryEntry[];
}

export interface SupplyHistoryEntry {
  readonly id: string;
  readonly kind: 'purchase' | 'count';
  /** Con lo que se empezó: no se esperaba nada todavía. */
  readonly isFirst: boolean;
  /** En una compra, lo que entró. En un conteo, la diferencia contra lo que se esperaba. */
  readonly quantity: number;
  readonly at: string;
  readonly person: string | null;
  readonly supplier: string | null;
}

/** Lo que necesita una tableta para contar y, quien mueve dinero, para registrar una compra. */
export interface SupplyShelf {
  readonly supplies: readonly ShelfSupply[];
  readonly suppliers: readonly ShelfSupplier[];
  readonly shoppingList: readonly ShoppingItem[];
}

export interface ShelfSupply extends SupplyMeasure {
  readonly id: string;
  readonly name: string;
  readonly estimated: number;
}

export interface ShelfSupplier {
  readonly id: string;
  readonly name: string;
  readonly supplies: readonly SuppliedItem[];
}

/** Cómo quedó después de contar. */
export interface CountResult {
  readonly level: 'low' | 'out' | null;
  readonly alertId: string | null;
  readonly onShoppingList: boolean;
}

export interface PurchasePage {
  readonly purchases: readonly PurchaseRecord[];
  readonly hasMore: boolean;
}

export interface PurchaseRecord {
  readonly id: string;
  readonly at: string;
  readonly supplier: string | null;
  readonly person: string;
  readonly total: number;
  readonly paidFromDrawer: boolean;
  /** Lo que salió de la caja menos lo que costó: en positivo no regresó, y en negativo se pagó aparte. */
  readonly difference: number;
  /** Eso que sobró todavía se espera en la caja. */
  readonly awaitsReturn: boolean;
  readonly lines: readonly PurchaseLine[];
}

/** Dinero que salió de la caja para comprar y del que faltan cuentas. */
export interface AdminPendingPurchase {
  readonly movementId: string;
  readonly supplierId: string | null;
  readonly reason: string;
  /** Lo que falta explicar o, si ya se anotó la compra, lo que falta regresar a la caja. */
  readonly left: number;
  readonly isBought: boolean;
  readonly person: string;
  readonly createdAt: string;
}

export interface SupplierPayments {
  /** Lo que se le ha pagado en los últimos 30 días. */
  readonly lastMonth: number;
  readonly payments: readonly SupplierPayment[];
  readonly hasMore: boolean;
}

export interface SupplierPayment {
  readonly id: string;
  readonly at: string;
  readonly person: string;
  readonly amount: number;
  readonly kind: 'purchase' | 'purchase_aside' | 'payment' | 'pending';
}

/** Las fechas son días de la tienda ("2026-12-26") y las horas, las de su reloj ("17:30"). */
export interface ShiftPerson {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly active: boolean;
}

export interface Shift {
  readonly id: string;
  readonly staffMemberId: string;
  readonly date: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly minutes: number;
}

export interface ShiftWeek {
  /** El lunes con el que empieza. */
  readonly week: string;
  readonly today: string;
  /** La semana anterior tiene turnos. */
  readonly canCopy: boolean;
  readonly people: readonly ShiftPerson[];
  readonly shifts: readonly Shift[];
}

export interface WeekCopied {
  readonly copied: number;
  /** Los que se encimaban con otro turno, o de alguien que ya no trabaja aquí. */
  readonly skipped: number;
}

export type AttendanceKind = 'in' | 'out';
export type AttendanceState = 'working' | 'done' | 'missing_check_out' | 'removed';

/** Lo que se le contesta a quien acaba de registrar su hora. */
export interface AttendanceReceipt {
  readonly checkInAt: string;
  readonly checkOutAt: string | null;
  readonly minutes: number | null;
}

export interface AttendanceCorrection {
  readonly kind: 'added' | 'changed' | 'removed';
  readonly by: string;
  readonly at: string;
  readonly previousCheckInAt: string | null;
  readonly previousCheckOutAt: string | null;
}

export interface AttendanceEntry {
  readonly id: string;
  /** El día en que entró. Ahí cuentan todas sus horas, aunque salga al día siguiente. */
  readonly date: string;
  readonly checkInAt: string;
  readonly checkOutAt: string | null;
  readonly state: AttendanceState;
  readonly minutes: number | null;
  readonly unconfirmed: boolean;
  /** De la más nueva a la más vieja. */
  readonly corrections: readonly AttendanceCorrection[];
}

export interface PersonAttendance extends ShiftPerson {
  readonly workedMinutes: number;
  readonly scheduledMinutes: number;
  readonly entries: readonly AttendanceEntry[];
}

export interface AttendanceWeek {
  readonly week: string;
  readonly today: string;
  readonly people: readonly PersonAttendance[];
}

export interface WeekdayHours {
  /** 0 es domingo. */
  readonly weekday: number;
  readonly opensAt: string;
  /** Antes de abrir: cierra al día siguiente. Igual: abre 24 horas. */
  readonly closesAt: string;
}

/** Sin horas, ese día no abre. */
export interface SpecialDay {
  readonly date: string;
  readonly opensAt: string | null;
  readonly closesAt: string | null;
}

export interface OpeningHours {
  readonly today: string;
  readonly week: readonly WeekdayHours[];
  readonly specialDays: readonly SpecialDay[];
}

/** Pagos menos devoluciones. */
export interface MoneyByMethod {
  readonly cash: number;
  readonly card: number;
  readonly transfer: number;
}

/** Lo primero que ve el dueño: cómo va el día y qué lo necesita. */
export interface TodayView {
  /** El que está abierto o, si no hay, el último que se cerró. */
  readonly day: TodayDay | null;
  readonly stockAlerts: readonly StockAlert[];
  readonly working: readonly PersonWorking[];
}

export interface TodayDay {
  readonly id: string;
  readonly labelDate: string;
  readonly sequence: number;
  readonly isPractice: boolean;
  readonly openedAt: string;
  readonly openedBy: string;
  readonly closedAt: string | null;
  readonly orders: number;
  readonly sales: number;
  readonly collected: MoneyByMethod;
  /** Lo que todavía deben los pedidos. */
  readonly pending: number;
  readonly preparing: number;
  readonly ready: number;
}

export interface PersonWorking {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly role: StaffRole;
  readonly since: string;
}

/** Días de venta, los dos incluidos. */
export interface DayRange {
  readonly from: string;
  readonly to: string;
}

export interface ReportView extends DayRange {
  /** El día de venta más reciente que cuenta. */
  readonly latest: string;
  /** El primero que cuenta. Vacío si todavía no hay ninguno. */
  readonly first: string | null;
  readonly trial: DayRange | null;
  readonly isPractice: boolean;
  readonly report: Report;
  readonly noticesSent: number;
  readonly noticesFailed: number;
}

export interface Report {
  readonly orders: number;
  readonly sales: number;
  readonly addedItems: number;
  readonly addedSales: number;
  readonly typicalWaitMinutes: number | null;
  readonly collected: MoneyByMethod;
  readonly days: readonly ReportDay[];
  readonly hours: readonly ReportHour[];
  readonly products: readonly ReportProduct[];
  readonly movements: readonly ReportMovement[];
  readonly cancelsByReason: readonly ReportCancel[];
  readonly cancelsByPerson: readonly ReportCancel[];
  readonly supplies: readonly ReportSupply[];
  readonly staff: readonly ReportPerson[];
  readonly offlineMinutes: number;
}

export interface ReportDay {
  readonly id: string;
  readonly labelDate: string;
  readonly sequence: number;
  readonly openedAt: string;
  readonly openedBy: string;
  readonly closedAt: string | null;
  readonly closedBy: string | null;
  readonly orders: number;
  readonly sales: number;
  readonly collected: MoneyByMethod;
  readonly expected: number | null;
  readonly counted: number | null;
  readonly differenceReason: string | null;
}

export interface ReportHour {
  /** Hora de la tienda, de 0 a 23. */
  readonly hour: number;
  readonly orders: number;
}

export interface ReportProduct {
  readonly productId: string;
  readonly name: string;
  readonly units: number;
  readonly sales: number;
}

export interface ReportMovement {
  readonly kind: 'in' | 'out';
  readonly reason: string;
  readonly times: number;
  readonly amount: number;
}

export interface ReportCancel {
  /** El motivo o la persona. Vacío si no se dijo. */
  readonly name: string | null;
  readonly orders: number;
  readonly items: number;
  /** Los que ya estaban hechos. */
  readonly wasted: number;
  readonly wastedAmount: number;
}

export interface ReportSupply {
  readonly supplyId: string;
  readonly name: string;
  readonly unit: SupplyUnit;
  readonly used: number;
  /** Lo que se gastó según los conteos. Vacío si no se contó en esos días. */
  readonly counted: number | null;
}

export interface ReportPerson {
  readonly staffMemberId: string;
  readonly name: string;
  readonly shifts: number;
  readonly minutes: number;
  /** Asistencias sin salida: no suman horas. */
  readonly incomplete: number;
}

/** En qué va el plan. Solo le llega al dueño que entró con su contraseña. */
export interface MePlan {
  readonly status: PlanStatus;
  /** Último día cubierto. Vacío en práctica. */
  readonly lastDay: string | null;
  /** Desde este día no se puede abrir caja. */
  readonly pausesOn: string | null;
  /** Faltan tres días o menos. */
  readonly endsSoon: boolean;
  /** 0 si no ha empezado el arranque guiado, 7 si ya lo terminó. */
  readonly onboardingStep: number;
}

export interface PlanView {
  readonly status: PlanStatus;
  readonly isPractice: boolean;
  readonly lastDay: string | null;
  readonly pausesOn: string | null;
  readonly paidUntil: string | null;
  readonly monthlyPrice: number;
  readonly trialDays: number;
  readonly graceDays: number;
  readonly hasSamplePrices: boolean;
  readonly hasProducts: boolean;
  readonly hasOpenDay: boolean;
}
