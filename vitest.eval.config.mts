import { defineConfig } from 'vitest/config';

/**
 * Mide los modelos de verdad: gasta saldo de Google o cupo de Cloudflare, según qué clave esté
 * en el entorno. No corre con `npm test`.
 */
export default defineConfig({
  test: { include: ['evals/**/*.eval.ts'], environment: 'node', testTimeout: 60_000, disableConsoleIntercept: true },
});
