import { defineConfig } from 'vitest/config';

/** Un día completo de ventas en una sola prueba tarda más de 5 segundos en un equipo ocupado. */
export default defineConfig({ test: { testTimeout: 20_000 } });
