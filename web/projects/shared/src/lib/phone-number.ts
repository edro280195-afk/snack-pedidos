const DIGITS = 10;

/** Las ciudades que se marcan con dos números. Las demás llevan tres. */
const SHORT_AREA = /^(33|55|56|81)/;

/**
 * Lee un teléfono como lo escriban o lo llene el celular: con espacios, guiones o la clave del país. La API revisa lo mismo.
 *
 * @returns Sus 10 números, o nulo si a simple vista no es un teléfono.
 */
export function readPhone(text: string): string | null {
  let digits = text.replace(/\D/g, '');
  if (digits.length > DIGITS && digits.startsWith('52')) {
    digits = digits.slice(2);
    digits = digits.length > DIGITS && digits.startsWith('1') ? digits.slice(1) : digits;
  }

  return digits.length === DIGITS && /^[2-9]/.test(digits) && new Set(digits).size > 1
    ? digits
    : null;
}

/** Separado como se dice en voz alta: 899 123 4567 o 55 1234 5678. */
export function formatPhone(digits: string): string {
  const area = SHORT_AREA.test(digits) ? 2 : 3;
  return [digits.slice(0, area), digits.slice(area, -4), digits.slice(-4)].join(' ');
}
