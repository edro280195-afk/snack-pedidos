import { cleanText, Command } from 'shared';

/** Lo que alguien escribió a mano. Lo demás lo pone la app. */
const WRITTEN: ReadonlySet<string> = new Set(['customerName', 'reason', 'differenceReason']);

/** El mismo cambio, con lo escrito a mano solo en letras y números. Si no había signos regresa el mismo objeto. */
export function withoutSigns(command: Command): Command {
  const plain = Object.entries(command.payload).flatMap(([key, value]: [string, unknown]) => {
    const text = WRITTEN.has(key) && typeof value === 'string' ? plainText(key, value) : value;
    return text === value ? [] : [[key, text] as const];
  });
  return plain.length === 0
    ? command
    : ({ ...command, payload: { ...command.payload, ...Object.fromEntries(plain) } } as Command);
}

/** Un pedido puede ir sin nombre. Un motivo no puede quedar vacío. */
function plainText(key: string, text: string): string | null {
  return (
    cleanText(text.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')) ??
    (key === 'customerName' ? null : 'Otro')
  );
}
