/** La pantalla del mostrador no se apaga sola. Regresa la función para soltarla. */
export function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  let wanted = true;

  // El sistema la suelta al cambiar de app: hay que pedirla otra vez al volver.
  const ask = async (): Promise<void> => {
    if (!wanted || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) {
      return;
    }

    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      // Con poca batería el sistema puede negarla. Se sigue vendiendo igual.
      lock = null;
    }
  };
  const onVisible = (): void => void ask();
  document.addEventListener('visibilitychange', onVisible);
  void ask();

  return () => {
    wanted = false;
    document.removeEventListener('visibilitychange', onVisible);
    void lock?.release();
  };
}
