/** Los nombres coinciden con los de la API. */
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
