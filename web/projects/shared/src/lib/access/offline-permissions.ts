import { DeviceRole, Permission } from './roles';

/**
 * Lo que una pantalla permite a quien puso su PIN sin internet. La API no pudo confirmar que fuera esa persona, así que
 * devolver dinero o ver la diferencia espera a que vuelva. Igual que en la API: rules/offline.json los compara.
 */
export const OFFLINE_PERMISSIONS: Readonly<Record<DeviceRole, readonly Permission[]>> = {
  counter: ['sell', 'prepare', 'edit_orders', 'run_sales_day', 'move_cash', 'count_supplies'],
  kitchen: ['prepare', 'count_supplies'],
  tv: [],
  admin: [],
};
