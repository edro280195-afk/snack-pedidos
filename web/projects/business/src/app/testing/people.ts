import { DeviceRole, Me, MeDevice, MePerson, Permission } from '../api/types';

const OWNER_PERMISSIONS: readonly Permission[] = [
  'sell',
  'manage_operation',
  'see_reports',
  'manage_business',
];

export function person(changes: Partial<MePerson> = {}): MePerson {
  return {
    id: 'persona-ana',
    name: 'Ana',
    color: 'elote',
    role: 'owner',
    signedInWith: 'password',
    hasUser: true,
    hasPin: true,
    mustChangePassword: false,
    permissions: OWNER_PERMISSIONS,
    ...changes,
  };
}

export const cashier = (changes: Partial<MePerson> = {}): MePerson =>
  person({
    id: 'persona-beto',
    name: 'Beto',
    role: 'cashier',
    signedInWith: 'pin',
    hasUser: false,
    permissions: ['sell'],
    ...changes,
  });

export const manager = (changes: Partial<MePerson> = {}): MePerson =>
  person({
    id: 'persona-luis',
    name: 'Luis',
    role: 'manager',
    permissions: ['sell', 'manage_operation', 'see_reports'],
    ...changes,
  });

export const device = (role: DeviceRole): MeDevice => ({
  id: `equipo-${role}`,
  name: 'Barra',
  role,
  letter: role === 'counter' ? 'A' : null,
});

export const NOBODY: Me = { business: null, device: null, person: null, plan: null };

export function me(changes: Partial<Me>): Me {
  return {
    business: {
      name: 'Elotes Luna',
      slug: 'elotes-luna',
      timezone: 'America/Matamoros',
      pinEnabled: true,
      isPractice: false,
    },
    device: null,
    person: null,
    plan: null,
    ...changes,
  };
}
