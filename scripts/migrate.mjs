#!/usr/bin/env node
/**
 * Aplica en orden los archivos de db/migrations que falten, cada uno
 * en su transacción. Lleva la cuenta en hierro_meta.migrations, fuera
 * de `public` para que el Data API no la exponga.
 * Uso: DATABASE_URL=... npm run db:migrate
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

export async function migrate(connectionString) {
  const dir = path.resolve(import.meta.dirname, '../db/migrations');
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(`create schema if not exists hierro_meta;
      create table if not exists hierro_meta.migrations (
        name text primary key, applied_at timestamptz not null default now())`);
    for (const name of fs.readdirSync(dir).sort()) {
      if (!name.endsWith('.sql')) continue;
      try {
        await client.query('begin');
        // Candado por transacción: vale también tras un pooler.
        await client.query('select pg_advisory_xact_lock(8383)');
        const { rowCount } = await client.query(
          'select 1 from hierro_meta.migrations where name = $1', [name]);
        if (rowCount) {
          await client.query('rollback');
          continue;
        }
        await client.query(fs.readFileSync(path.join(dir, name), 'utf8'));
        await client.query('insert into hierro_meta.migrations (name) values ($1)', [name]);
        await client.query('commit');
      } catch (error) {
        await client.query('rollback');
        throw new Error(`${name}: ${error.message}`, { cause: error });
      }
      console.log(`Aplicada ${name}`);
    }
    // El Data API (PostgREST) relee las tablas con este aviso.
    await client.query("notify pgrst, 'reload schema'");
    console.log('Base al día.');
  } finally {
    await client.end();
  }
}

if (process.argv[1] === import.meta.filename) {
  if (!process.env.DATABASE_URL) {
    console.error('Falta DATABASE_URL.');
    process.exit(1);
  }
  await migrate(process.env.DATABASE_URL);
}
