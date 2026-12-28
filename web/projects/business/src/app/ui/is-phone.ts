/** Más angosto que esto es un celular: no se ofrece como pantalla del negocio. */
const SMALLEST_TABLET = 600;

export const isPhone = (): boolean => window.innerWidth < SMALLEST_TABLET;
