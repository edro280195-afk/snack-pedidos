import { OrderApi } from '../order/order-api';

/** Los códigos del icono sirven una vez, pero el icono siempre abre la misma dirección. */
const USED_CODE = 'enlace-usado';

/** En iPhone el icono no comparte nada con Safari: la primera vez se une con la página desde la que se guardó. */
export async function useIconCode(api: OrderApi, business: string, code: string): Promise<void> {
  if (localStorage.getItem(USED_CODE) === code) {
    return;
  }

  try {
    await api.useInstallCode(business, code);
    localStorage.setItem(USED_CODE, code);
  } catch {
    // Ya se usó o venció. El pedido abre igual y ahí mismo se pueden pedir los avisos.
  }
}
