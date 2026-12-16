import { defineConfig } from '@playwright/test';

/**
 * Playwright — Hierro 83 (T3).
 * Levanta `next dev` en el puerto 3000 para los specs e2e.
 * Los specs interceptan /api/* (page.route): no hay proyecto
 * Supabase vivo en este entorno.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 3000',
    url: 'http://localhost:3000/entreno',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
