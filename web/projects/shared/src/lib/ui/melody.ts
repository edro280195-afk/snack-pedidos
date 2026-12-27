export interface Note {
  readonly pitch: number;
  /** Segundos desde que empieza el sonido. */
  readonly at: number;
  readonly length: number;
}

/** Toca unas notas. Se generan en el equipo: no hay archivos que descargar. */
export function playMelody(context: AudioContext, notes: readonly Note[], loudness: number): void {
  for (const note of notes) {
    const start = context.currentTime + note.at;
    const end = start + note.length;
    const tone = context.createOscillator();
    tone.type = 'triangle';
    tone.frequency.value = note.pitch;

    // Entra y sale suave: cortado de golpe truena la bocina.
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(loudness, start + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    tone.connect(envelope).connect(context.destination);
    tone.start(start);
    tone.stop(end);
  }
}
