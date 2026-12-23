import { defineConfig } from '@playwright/test';

/**
 * E2E contra un Supabase LOCAL de verdad (nada simulado).
 * Antes: `npx supabase start` y .env.local con sus datos; ver
 * README, «Probar con Supabase local».
 */
export default defineConfig({
  testDir: './e2e-live',
  timeout: 60_000,
  workers: 1,
  use: { baseURL: 'http://localhost:3000', actionTimeout: 10_000 },
  webServer: {
    command: 'npm run dev -- --port 3000',
    url: 'http://localhost:3000/entrar',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
