import { defineConfig } from 'vitest/config';

// Con las dos, Cloudflare contesta lo que Google falle y parecería que Google acertó.
if (process.env.GEMINI_API_KEY && process.env.CLOUDFLARE_AI_TOKEN) {
  throw new Error('Deja una sola clave, la del que quieras medir: GEMINI_API_KEY o las de CLOUDFLARE_*.');
}

/**
 * Mide los modelos de verdad: gasta saldo de Google o cupo de Cloudflare, según qué clave esté
 * en el entorno. No corre con `npm test`.
 */
export default defineConfig({
  test: { include: ['evals/**/*.eval.ts'], environment: 'node', testTimeout: 60_000, disableConsoleIntercept: true },
});
