import { PlanStatus } from 'shared';

/** Quien administra Antojo Listo. No pertenece a ningún negocio. */
export interface PlatformMe {
  readonly username: string;
  readonly mustChangePassword: boolean;
}

export interface BusinessSummary {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly timezone: string;
  readonly plan: PlanStatus;
  /** Último día que cubre su prueba o su pago. */
  readonly lastDay: string | null;
  /** Desde este día no puede abrir caja. */
  readonly pausesOn: string | null;
  readonly createdAt: string;
  readonly lastSeenAt: string | null;
}

export interface PlatformBusinesses {
  readonly monthlyPrice: number;
  readonly businesses: readonly BusinessSummary[];
}

export type PlatformActionKind = 'created' | 'paid' | 'suspended' | 'resumed' | 'owner_reset';

export interface PlatformEntry {
  readonly id: string;
  readonly kind: PlatformActionKind;
  readonly actor: string;
  readonly detail: string | null;
  readonly amount: number | null;
  readonly coveredUntil: string | null;
  readonly createdAt: string;
}

export interface BusinessOwner {
  readonly name: string;
  readonly username: string;
}

/** Nada de esto dice qué vende ni a quién. */
export interface BusinessDetail {
  readonly summary: BusinessSummary;
  readonly isPractice: boolean;
  readonly paidUntil: string | null;
  readonly owners: readonly BusinessOwner[];
  readonly people: number;
  readonly devices: number;
  readonly history: readonly PlatformEntry[];
}

export interface BusinessCreated {
  readonly id: string;
  readonly ownerUsername: string;
  /** Se ve una sola vez. Vacía si esa persona ya tenía usuario. */
  readonly temporaryPassword: string | null;
}
