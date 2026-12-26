/** Lo que se va tecleando en el teclado de la pantalla: "", "12", "12.", "12.50". */
const MAX_WHOLE_DIGITS = 6;

export function pressKey(text: string, key: string): string {
  const [whole, cents] = text.split('.') as [string, string?];
  if (key === '.') {
    return text.includes('.') ? text : `${text === '' ? '0' : text}.`;
  }

  if (cents !== undefined) {
    return cents.length < 2 ? text + key : text;
  }

  if (whole === '0') {
    return key;
  }

  return whole.length < MAX_WHOLE_DIGITS ? text + key : text;
}

export function readAmount(text: string): number | null {
  return text === '' ? null : Number(text);
}
