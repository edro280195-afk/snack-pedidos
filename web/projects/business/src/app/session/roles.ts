import { IconName } from 'shared';
import { DeviceRole, StaffRole } from '../api/types';

interface RoleText {
  readonly id: StaffRole;
  readonly name: string;
  readonly can: string;
}

export const STAFF_ROLES: readonly RoleText[] = [
  { id: 'cashier', name: 'Caja', can: 'Toma pedidos y cobra' },
  { id: 'kitchen', name: 'Cocina', can: 'Prepara pedidos' },
  { id: 'manager', name: 'Encargado', can: 'También menú y reportes' },
  { id: 'owner', name: 'Dueño', can: 'Todo, incluso personal' },
];

export function staffRoleName(role: StaffRole): string {
  return STAFF_ROLES.find((option) => option.id === role)?.name ?? '';
}

interface DeviceText {
  readonly name: string;
  readonly use: string;
  readonly icon: IconName;
}

export const DEVICE_ROLES: Readonly<Record<DeviceRole, DeviceText>> = {
  counter: { name: 'Mostrador', use: 'Tomar pedidos y cobrar', icon: 'cash' },
  kitchen: { name: 'Cocina', use: 'Ver qué preparar', icon: 'soup' },
  admin: { name: 'Administración', use: 'Personal, pantallas y ajustes', icon: 'sliders' },
  tv: { name: 'Tele', use: 'Avisar qué pedido está listo', icon: 'tv' },
};
