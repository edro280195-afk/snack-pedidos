/** Contrato con la API. Los nombres coinciden con los registros de C#. */
export type StaffRole = 'owner' | 'manager' | 'cashier' | 'kitchen';
export type DeviceRole = 'counter' | 'kitchen' | 'tv' | 'admin';

export type Permission =
  | 'sell'
  | 'prepare'
  | 'edit_orders'
  | 'refund'
  | 'run_sales_day'
  | 'see_difference'
  | 'move_cash'
  | 'count_supplies'
  | 'manage_operation'
  | 'see_reports'
  | 'manage_business';

export interface MeBusiness {
  readonly name: string;
  readonly slug: string;
  readonly pinEnabled: boolean;
}

export interface MeDevice {
  readonly id: string;
  readonly name: string;
  readonly role: DeviceRole;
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
}
