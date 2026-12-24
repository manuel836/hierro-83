#!/usr/bin/env node
/**
 * Carga data/foods-usda.json (USDA FoodData Central, CC0) como alimentos
 * compartidos. Se puede repetir: actualiza por slug.
 *
 *   npm run db:foods        # necesita DATABASE_URL y la migración 0006
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const normalize = (value) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export async function importFoods(client, foods) {
  await client.query('begin');
  try {
    // Los alimentos compartidos sin slug son anteriores a la biblioteca: no
    // se tocan ni se duplican.
    const { rows: existing } = await client.query(
      'select name from public.foods where user_id is null and slug is null',
    );
    const taken = new Set(existing.map((food) => normalize(food.name)));
    const rows = foods.filter((food) => !taken.has(normalize(food.name)));
    const { rowCount } = await client.query(
      `insert into public.foods
         (user_id, source, slug, name, category, serving_g, kcal,
          protein_g, carbs_g, fat_g, micronutrients, portions)
       select null, 'seed', slug, name, category, serving_g, kcal,
          protein_g, carbs_g, fat_g, micronutrients, portions
       from jsonb_to_recordset($1::jsonb) as food(
         slug text, name text, category text, serving_g numeric, kcal numeric,
         protein_g numeric, carbs_g numeric, fat_g numeric,
         micronutrients jsonb, portions jsonb)
       on conflict (slug) do update set
         name = excluded.name, category = excluded.category,
         serving_g = excluded.serving_g, kcal = excluded.kcal,
         protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
         fat_g = excluded.fat_g, micronutrients = excluded.micronutrients,
         portions = excluded.portions, updated_at = now()
       where foods.user_id is null`,
      [JSON.stringify(rows)],
    );
    if (rowCount !== rows.length) {
      throw new Error(`Se escribieron ${rowCount} de ${rows.length} alimentos`);
    }
    await client.query('commit');
    return rows.length;
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

if (process.argv[1] === import.meta.filename) {
  if (!process.env.DATABASE_URL) {
    console.error('Uso: npm run db:foods (con DATABASE_URL)');
    process.exit(1);
  }
  const foods = JSON.parse(
    fs.readFileSync(path.join(import.meta.dirname, '../data/foods-usda.json'), 'utf8'),
  );
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  console.log(`Alimentos: ${await importFoods(client, foods)}`);
  await client.end();
}
