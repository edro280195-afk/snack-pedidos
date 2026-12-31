/** Motivos que la tableta puede dar sin internet. Son los mismos textos de la API: rules/rejections.json los compara. */
export const REJECTIONS = {
  not_allowed: 'No tienes permiso',
  wrong_device: 'Eso se hace desde otra pantalla',
  person_not_found: 'Esa persona ya no tiene acceso',
  reason_missing: 'Falta el motivo',
  amount_invalid: 'Revisa la cantidad',

  day_already_open: 'Ya hay un día abierto',
  day_not_open: 'Primero abre la caja',
  day_closed: 'Ese día ya se cerró',
  plan_suspended: 'Tu plan está en pausa. Renuévalo para abrir un día nuevo',
  count_mismatch: 'El conteo no coincide con el total',
  orders_open: 'Hay pedidos sin entregar',
  balances_pending: 'Hay dinero por cobrar o devolver',
  transfers_pending: 'Hay transferencias por revisar',
  difference_reason_missing: 'Falta el motivo de la diferencia',
  not_enough_cash: 'En la caja no hay tanto dinero',
  left_more_than_counted: 'No puedes dejar más de lo que contaste',
  purchase_not_pending: 'Esa compra ya se anotó',

  order_not_found: 'No encontramos ese pedido',
  order_already_exists: 'Ese pedido ya estaba registrado',
  order_empty: 'Agrega al menos un producto',
  order_delivered: 'El pedido ya se entregó',
  order_cancelled: 'El pedido está cancelado',
  order_not_ready: 'Todavía falta preparar algo',
  balance_due: 'Falta cobrar',
  credit_due: 'Falta devolver dinero',
  nothing_to_undo: 'No hay nada que deshacer',
  undo_expired: 'Ya pasó el minuto para deshacer',
  already_refunded: 'Ya se devolvió el dinero',

  product_not_found: 'Ese producto ya no está en el menú',
  option_not_found: 'Esa opción ya no está en el menú',
  item_not_found: 'Ese producto no está en el pedido',
  item_not_active: 'Ese producto ya no cuenta en el pedido',
  item_done: 'Ese producto ya está hecho',
  item_not_cancelled: 'Ese producto no está cancelado',

  request_pending: 'Primero responde lo que pidió el cliente',
  request_resolved: 'Esa solicitud ya se respondió',

  pickup_not_found: 'No encontramos ese pedido de la app',
  pickup_resolved: 'Ese pedido ya se contestó',
  pickup_expired: 'Se pasó el tiempo para contestarlo',

  tendered_short: 'Lo que recibiste no alcanza',
  payment_exceeds_balance: 'Es más de lo que falta por cobrar',
  refund_exceeds_credit: 'Es más de lo que hay que devolver',
  payment_not_found: 'No encontramos ese pago',
  transfer_not_pending: 'Esa transferencia ya se revisó',

  already_checked_in: 'Ya registraste tu entrada',
  not_checked_in: 'Primero registra tu entrada',
} as const;

export type RejectionCode = keyof typeof REJECTIONS;

/** El resultado, o el código de por qué no se pudo. */
export type Checked<T extends object> = T | RejectionCode;

export function isRejected<T extends object>(result: Checked<T>): result is RejectionCode {
  return typeof result === 'string';
}
