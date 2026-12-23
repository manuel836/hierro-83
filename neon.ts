import { defineConfig } from '@neon/config/v1';

/**
 * Servicios de Neon que usa la app. `npx neon@latest deploy` los crea;
 * después, `npm run db:migrate` crea las tablas.
 */
export default defineConfig({
  auth: true,
  dataApi: true,
  buckets: {
    'progress-photos': { access: 'private' },
    'set-videos': { access: 'private' },
  },
});
