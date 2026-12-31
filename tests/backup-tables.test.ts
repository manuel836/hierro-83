/** Que ninguna tabla se quede fuera de las copias sin que alguien lo decida. */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { NOT_COPIED, TABLES } from '../lib/backup/tables';

const DIR = 'db/migrations';
const sql = readdirSync(DIR)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(`${DIR}/${name}`, 'utf8'))
  .join('\n')
  .replace(/--.*$/gm, '');

/** Tabla → lo que dice entre paréntesis. */
const created = new Map(
  [...sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+) \(([\s\S]*?)\n\);/g)].map(
    ([, name, body]) => [name, body],
  ),
);

test('toda tabla de las migraciones se copia o dice por qué no', () => {
  expect(created.size).toBe([...sql.matchAll(/create table /g)].length);
  const known = [...TABLES.map(({ table }) => table), ...Object.keys(NOT_COPIED)];
  expect([...created.keys()].sort()).toEqual([...known].sort());
  expect(Object.values(NOT_COPIED).every(Boolean)).toBe(true);
});

test('cada tabla declara a sus dueños y a sus padres como la base', () => {
  const nameOf = Object.fromEntries(TABLES.map(({ field, table }) => [field, table]));
  const seen = new Set<string>();
  for (const { table, owned, links, soft } of TABLES) {
    const body = created.get(table)!;
    expect(/^\s*user_id uuid/m.test(body), table).toBe(owned);
    const parents = [...body.matchAll(/^\s*(\w+) uuid([^,]*?)references (?:public\.)?(\w+)\(/gm)]
      .filter(([, , , parent]) => parent !== 'profiles')
      .map(([, column, , parent]) => `${column} → ${parent}`);
    // Esta llave se agrega después, con alter table.
    if (table === 'workout_sessions') parents.push('program_day_id → program_days');
    expect(links.map(({ column, to }) => `${column} → ${nameOf[to]}`).sort(), table).toEqual(parents.sort());
    for (const { column, to, required } of links) {
      expect(seen.has(nameOf[to]), `${nameOf[to]} va antes que ${table}`).toBe(true);
      const nullable = !new RegExp(`${column} uuid (not null|primary key)`).test(body);
      expect(required, `${table}.${column}`).toBe(!nullable);
    }
    if (soft === 'deleted_at') expect(body, table).toContain('deleted_at');
    else expect(body, table).not.toContain('deleted_at');
    seen.add(table);
  }
});
