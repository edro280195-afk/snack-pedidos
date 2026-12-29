import { cleanText, Command } from 'shared';

/** Lo que alguien escribió a mano. Lo demás lo pone la app. */
const WRITTEN: ReadonlySet<string> = new Set(['customerName', 'reason', 'differenceReason']);

/** El mismo cambio, con lo escrito a mano solo en letras y números. Si no había signos regresa el mismo objeto. */
export function withoutSigns(command: Command): Command {
  let changed = false;
  const payload = Object.fromEntries(
    Object.entries(command.payload).map(([key, value]: [string, unknown]) => {
      if (!WRITTEN.has(key) || typeof value !== 'string') {
        return [key, value];
      }

      const plain = cleanText(value.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' '));
      changed ||= plain !== value;
      // Un pedido puede ir sin nombre. Un motivo no puede quedar vacío.
      return [key, plain ?? (key === 'customerName' ? null : 'Otro')];
    }),
  );
  return changed ? ({ ...command, payload } as Command) : command;
}
