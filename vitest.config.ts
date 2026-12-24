import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Las reglas con miles de casos inventados tardan más si la máquina está ocupada.
    testTimeout: 20_000,
  },
});
