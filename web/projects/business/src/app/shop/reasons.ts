/** Motivos de un toque. "Otro" no va aquí: ReasonPicker siempre lo agrega al final. */
export const CANCEL_REASONS = ['Ya no lo quiso', 'Tardó mucho', 'Se hizo por error'] as const;

/** Para quitar un producto que ya se preparó, o devolver uno que ya se entregó. */
export const WASTE_REASONS = ['Salió mal', 'Ya no lo quiso'] as const;

/** Por qué no se puede agregar lo que pidió el cliente. */
export const REFUSE_REASONS = ['Ya está empacado', 'Se acabó', 'Ya vamos a cerrar'] as const;

/** Estos tres preguntan a quién fue el dinero y qué se compró. */
export const PAY_SUPPLIER = 'Pago a proveedor';
export const BUY_SUPPLIES = 'Hielo o insumos';
export const GO_SHOPPING = 'Para ir a comprar';
export const MONEY_OUT_REASONS = [
  PAY_SUPPLIER,
  BUY_SUPPLIES,
  GO_SHOPPING,
  'Retiro del dueño',
  'Cambio',
] as const;
export const MONEY_IN_REASONS = ['Cambio', 'Lo puso el dueño'] as const;
export const DIFFERENCE_REASONS = [
  'Di mal el cambio',
  'Faltó registrar un gasto',
  'No sé',
] as const;
