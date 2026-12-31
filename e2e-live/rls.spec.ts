/**
 * Permisos de la base contra Postgres real: una cuenta intenta leer,
 * alterar o apropiarse de datos de otra. Todo ocurre en transacciones
 * que se revierten. Necesita DATABASE_URL (la de `npm run dev:backend`).
 */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import pg from 'pg';

const ANA = 'aaaaaaaa-0000-4000-8000-000000000001';
const BETO = 'bbbbbbbb-0000-4000-8000-000000000002';
const SESSION = 'aaaaaaaa-1111-4000-8000-000000000001';
const LINK = 'aaaaaaaa-2222-4000-8000-000000000001';
const FOOD = 'aaaaaaaa-3333-4000-8000-000000000001';
const MEAL = 'aaaaaaaa-4444-4000-8000-000000000001';
const PROGRAM = 'aaaaaaaa-5555-4000-8000-000000000001';
const CARO = 'cccccccc-0000-4000-8000-000000000009';
let CODE = '';

let db: pg.Client;

/** Actúa como lo hace el Data API: rol más claims del JWT. */
async function actAs(id: string | null, email = `${id}@example.com`) {
  await db.query(`set local role ${id ? 'authenticated' : 'anonymous'}`);
  await db.query(`select set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify(id ? { sub: id, email, role: 'authenticated' } : {}),
  ]);
}

/** Debe rechazarse; el savepoint mantiene viva la transacción. */
async function denied(sql: string) {
  await db.query('savepoint intento');
  await expect(db.query(sql), sql).rejects.toMatchObject({ code: '42501' });
  await db.query('rollback to intento');
}

const count = async (table: string) =>
  Number((await db.query(`select count(*) from ${table}`)).rows[0].count);

test.beforeEach(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query('begin');
  await actAs(BETO);
  await db.query('select ensure_profile()');
  await actAs(ANA);
  await db.query('select ensure_profile()');
  await db.query(`
    insert into body_weight_logs (user_id, log_date, weight_kg)
      values ('${ANA}', '2026-01-01', 80);
    insert into workout_sessions (id, client_id, user_id)
      values ('${SESSION}', gen_random_uuid(), '${ANA}');`);
});
test.afterEach(async () => {
  await db.query('rollback');
  await db.end();
});

const linkAsClient = `insert into coach_clients (id, coach_id, client_id)
  values ('${LINK}', '${BETO}', '${ANA}')`;

/** Beto da su código y Ana lo usa. El vínculo se renombra a LINK; al final actúa Ana. */
async function connect() {
  await actAs(BETO);
  CODE = (await db.query('select coach_code(false) as code')).rows[0].code;
  await actAs(ANA);
  await db.query(`select join_coach('${CODE}')`);
  await db.query('reset role');
  await db.query(`update coach_clients set id = '${LINK}' where client_id = '${ANA}' and coach_id = '${BETO}'`);
  await actAs(ANA);
}

const checkIn = `insert into check_ins (coach_client_id, client_id, coach_id, due_date)
  values ('${LINK}', '${ANA}', '${BETO}', '2026-01-08')`;

/** Falla con ese código; la transacción sigue viva. */
async function fails(sql: string, code: string) {
  await db.query('savepoint intento');
  await expect(db.query(sql), sql).rejects.toMatchObject({ code });
  await db.query('rollback to intento');
}

test('sin sesión no se lee ni se crea nada', async () => {
  await actAs(null);
  for (const table of ['profiles', 'foods', 'sets', 'coach_clients', 'coach_codes']) {
    await denied(`select * from ${table}`);
  }
  await denied('select ensure_profile()');
  await denied(`select is_active_coach('${BETO}', '${ANA}')`);
  await denied(`select coach_name_of('${CODE}')`);
  await denied(`select join_coach('${CODE}')`);
  await denied('select * from my_coach()');
  await denied('select coach_code(false)');
  await denied(`select * from athlete_food('${ANA}', '2026-01-01', '2026-01-07')`);
  await denied(`select set_checkin_day('${ANA}', 0, '2026-01-01')`);
});

test('una cuenta ajena no ve ni toca los datos', async () => {
  await actAs(BETO);
  expect(await count('body_weight_logs')).toBe(0);
  expect(await count('workout_sessions')).toBe(0);
  expect(await count('profiles')).toBe(1);
  expect(
    (await db.query('update body_weight_logs set weight_kg = 50')).rowCount,
  ).toBe(0);
  await denied(`insert into sets (client_id, session_id, user_id, exercise_id,
      set_index, weight_kg, reps)
    select gen_random_uuid(), '${SESSION}', '${BETO}', id, 0, 100, 5
    from exercises limit 1`);
  await denied(`insert into progress_photos (user_id, log_date, storage_path, side)
    values ('${BETO}', '2026-01-01', '${ANA}/x.jpg', 'front')`);
});

test('nadie se nombra coach de otra persona', async () => {
  // Ni insertando a mano: solo se conecta quien entrena, con el código.
  await denied(linkAsClient);
  await actAs(BETO);
  await denied(linkAsClient);
  await denied(`insert into programs (user_id, coach_id, name, weeks)
    values ('${ANA}', '${BETO}', 'x', 4)`);
  await denied(`insert into session_reviews (session_id, coach_id, client_id, feedback)
    values ('${SESSION}', '${BETO}', '${ANA}', 'hola')`);
});

test('el cliente da acceso a su coach y se lo puede quitar', async () => {
  await connect();
  await db.query(checkIn);
  await actAs(BETO);
  expect(await count('body_weight_logs')).toBe(1);
  await denied(`insert into programs (user_id, coach_id, name, weeks)
    values ('${ANA}', '${BETO}', 'Fuerza', 4)`);
  await db.query(`insert into session_reviews (session_id, coach_id, client_id, feedback)
    values ('${SESSION}', '${BETO}', '${ANA}', 'Buen trabajo')`);
  await denied(`update session_reviews set client_id = '${BETO}'`);

  expect(await count('check_ins')).toBe(1);
  await actAs(ANA);
  await db.query(`update coach_clients set status = 'former'`);
  await actAs(BETO);
  expect(await count('body_weight_logs')).toBe(0);
  // Tampoco lo que le contestó.
  expect(await count('check_ins')).toBe(0);
  await denied(`update coach_clients set status = 'active'`);
  await actAs(ANA);
  await denied(`update coach_clients set status = 'active'`);
  expect(await count('check_ins')).toBe(1);
});

test('un coach que ya terminó no escribe ni recibe nada nuevo', async () => {
  await connect();
  await db.query(checkIn);
  await actAs(BETO);
  await db.query(`insert into session_reviews (session_id, coach_id, client_id, feedback)
    values ('${SESSION}', '${BETO}', '${ANA}', 'Buen trabajo')`);
  await db.query(`insert into coach_messages (coach_client_id, sender_id, body) values ('${LINK}', '${BETO}', 'hola')`);
  await db.query(`update session_reviews set next_session_note = 'más lento'`);
  await actAs(ANA);
  await db.query(`update coach_clients set status = 'former'`);
  await denied(`insert into coach_messages (coach_client_id, sender_id, body) values ('${LINK}', '${ANA}', 'gracias')`);
  await denied(`update check_ins set answers = '{"a": 1}', status = 'completed'`);
  await denied(checkIn.replace('2026-01-08', '2026-01-15'));
  await actAs(BETO);
  await denied(checkIn.replace('2026-01-08', '2026-01-15'));
  await denied(`insert into coach_messages (coach_client_id, sender_id, body) values ('${LINK}', '${BETO}', 'sigo aquí')`);
  await denied(`update session_reviews set next_session_note = 'otra nota'`);
  // Lo de antes se sigue leyendo, y puede quitar su texto.
  expect(await count('coach_messages')).toBe(1);
  expect((await db.query(`update session_reviews set feedback = '', next_session_note = ''`)).rowCount).toBe(1);
});

test('no se puede usar el ejercicio propio de otra persona', async () => {
  const { rows } = await db.query(`insert into exercises (user_id, name)
    values ('${ANA}', 'Secreto') returning id`);
  await actAs(BETO);
  await denied(`insert into template_exercises (template_id, exercise_id)
    select id, '${rows[0].id}' from workout_templates limit 1`);
});

test('si el coach borra su cuenta, la revisión queda sin texto ni autor', async () => {
  await connect();
  await actAs(BETO);
  await db.query(`insert into session_reviews (session_id, coach_id, client_id, feedback)
    values ('${SESSION}', '${BETO}', '${ANA}', 'Buen trabajo')`);
  // Los mismos pasos que deleteMe (lib/import/strong.ts).
  await db.query(`update session_reviews set feedback = '', next_session_note = ''
    where coach_id = '${BETO}'`);
  await db.query(`delete from profiles where id = '${BETO}'`);
  await actAs(ANA);
  const { rows } = await db.query('select coach_id, feedback from session_reviews');
  expect(rows).toEqual([{ coach_id: null, feedback: '' }]);
});

test('el correo del perfil es el verificado y no bloquea a nadie', async () => {
  await actAs(BETO);
  await denied(`update profiles set email = 'otra@example.com'`);
  await denied(`insert into profiles (id, name, email)
    values ('cccccccc-0000-4000-8000-000000000003', 'x', 'x@example.com')`);
  // Cuenta borrada en Neon Auth y creada de nuevo con el mismo correo.
  await actAs('dddddddd-0000-4000-8000-000000000004', `${ANA}@example.com`);
  await db.query('select ensure_profile()');
  expect(await count('profiles')).toBe(1);
});

test('cada cuenta recibe su copia de la semilla, una sola vez', async () => {
  await db.query('select ensure_profile()');
  expect(await count('workout_templates')).toBe(3);
  expect(await count('template_exercises')).toBe(9);
  expect(await count('nutrition_targets')).toBe(3);
  await actAs(BETO);
  expect(await count('workout_templates')).toBe(3);
});

test('una rutina, un programa o una comida ajenos no se leen ni se usan', async () => {
  await db.query(`
    insert into session_exercises (session_id, exercise_id)
      select '${SESSION}', id from exercises where user_id is null limit 1;
    insert into foods (id, user_id, name, serving_g, kcal, protein_g, carbs_g, fat_g, source)
      values ('${FOOD}', '${ANA}', 'Secreto', 100, 100, 1, 1, 1, 'custom');
    insert into favorite_foods (user_id, food_id) values ('${ANA}', '${FOOD}');
    insert into saved_meals (id, user_id, name) values ('${MEAL}', '${ANA}', 'Cena');
    insert into saved_meal_items (meal_id, food_id, servings)
      values ('${MEAL}', '${FOOD}', 1);
    insert into programs (id, user_id, name, weeks, slug)
      values ('${PROGRAM}', '${ANA}', 'Fuerza', 4, '531');
    insert into program_days (program_id, week, day, title)
      values ('${PROGRAM}', 1, 1, 'Banca');`);
  await actAs(BETO);
  for (const table of [
    'session_exercises',
    'favorite_foods',
    'saved_meals',
    'saved_meal_items',
    'programs',
    'program_days',
  ]) {
    expect(await count(table), table).toBe(0);
  }
  await denied(`insert into session_exercises (session_id, exercise_id)
    select '${SESSION}', id from exercises where user_id is null limit 1`);
  await denied(`insert into saved_meal_items (meal_id, food_id, servings)
    select '${MEAL}', id, 1 from foods where user_id is null limit 1`);
  await denied(`insert into favorite_foods (user_id, food_id)
    values ('${BETO}', '${FOOD}')`);
  await denied(`insert into food_logs
      (client_id, user_id, food_id, log_date, meal, servings, kcal, protein_g, carbs_g, fat_g)
    values (gen_random_uuid(), '${BETO}', '${FOOD}', '2026-01-01', 'cena', 1, 1, 1, 1, 1)`);
});

test('molestias y revisiones son solo de su dueño, ni el coach las ve', async () => {
  const review = 'aaaaaaaa-6666-4000-8000-000000000001';
  await db.query(`
    insert into programs (id, user_id, name, weeks, slug)
      values ('${PROGRAM}', '${ANA}', 'Fuerza', 4, 'personal-powerlifting');
    insert into program_days (program_id, week, day, title)
      values ('${PROGRAM}', 2, 1, 'Banca');
    insert into session_feedback (session_id, user_id, feedback)
      values ('${SESSION}', '${ANA}', '{"pain":{"area":"knee","level":7}}');
    insert into program_reviews (id, user_id, program_id, week, answers, suggestions)
      values ('${review}', '${ANA}', '${PROGRAM}', 1, '{"pain":[]}', '[]');`);
  await connect();
  const days = (was: string) => `(select jsonb_agg(jsonb_build_object(
      'id', id, 'was', '${was}'::jsonb, 'prescription', '[1]'::jsonb))
    from program_days where program_id = '${PROGRAM}')`;
  const apply = (who: string, was = '[]') =>
    `select apply_program_review('${review}', '{x}', ${days(was)},
      '{"by":"${who}"}', '{"excluded":["a"]}') as ok`;
  const state = async () =>
    (
      await db.query(`select p.config, d.prescription from programs p
        join program_days d on d.program_id = p.id where p.id = '${PROGRAM}'`)
    ).rows[0];

  await actAs(BETO);
  expect(await count('workout_sessions')).toBe(1);
  expect(await count('session_feedback')).toBe(0);
  expect(await count('program_reviews')).toBe(0);
  await denied(`insert into program_reviews (user_id, program_id, week, answers, suggestions)
    values ('${BETO}', '${PROGRAM}', 2, '{}', '[]')`);
  await denied(`insert into session_feedback (session_id, user_id, feedback)
    values ('${SESSION}', '${BETO}', '{}')`);
  expect((await db.query(apply('beto'))).rows[0].ok).toBe(false);

  await actAs(ANA);
  // Si el día cambió desde que se leyó, no se aplica nada.
  await db.query('savepoint viejo');
  await expect(db.query(apply('ana', '[9]'))).rejects.toMatchObject({ code: 'PT409' });
  await db.query('rollback to viejo');
  expect((await db.query(apply('ana'))).rows[0].ok).toBe(true);
  expect((await db.query(apply('otra vez'))).rows[0].ok).toBe(false);
  expect(await state()).toEqual({
    config: { by: 'ana', planner: { excluded: ['a'] } },
    prescription: [1],
  });
  await db.query(
    `select swap_program_exercise('${PROGRAM}', '${ANA}', '[]', 'leg-press', 'unavailable')`,
  );
  expect((await state()).config.planner.unavailable).toEqual(['leg-press']);
});

test('crear un programa archiva el anterior, y repetirlo no crea otro', async () => {
  const create = (id: string, replace: string) =>
    db.query(`select create_program('${id}', '${ANA}', 'P', 'personal-hipertrofia', 4,
      '2026-01-01', '{}', '[{"week":1,"day":1,"title":"A","prescription":[]}]', '{}',
      ${replace}, 'archived')`);
  await create(PROGRAM, 'null');
  await create(PROGRAM, 'null');
  const second = 'aaaaaaaa-5555-4000-8000-000000000002';
  await create(second, `'${PROGRAM}'`);
  const { rows } = await db.query('select id, status from programs order by id');
  expect(rows).toEqual([
    { id: PROGRAM, status: 'archived' },
    { id: second, status: 'active' },
  ]);
  expect(await count('program_days')).toBe(2);
  // Nadie crea un programa a nombre de otra persona.
  await actAs(BETO);
  await denied(`select create_program('aaaaaaaa-5555-4000-8000-000000000003', '${ANA}', 'P',
    'personal-hipertrofia', 4, '2026-01-01', '{}', '[]', '{}', null, 'archived')`);
});

test('planes de alimentación y sus revisiones son solo de su dueño, ni el coach', async () => {
  const plan = 'aaaaaaaa-7777-4000-8000-000000000001';
  const review = 'aaaaaaaa-8888-4000-8000-000000000001';
  const target = '{"kcal":2000,"proteinG":150,"carbsG":200,"fatG":67}';
  const targets = `{"default":${target},"training":${target},"rest":${target}}`;
  const answers = '{"unavailable":[],"excluded":[],"favorites":["limon"]}';
  const create = (id: string, replace = false) =>
    `select create_nutrition_plan('${id}', '${ANA}', '2026-01-01', '${answers}', '{}',
      '${targets}', ${replace})`;
  await db.query(create(plan));
  // Repetirlo no crea otro; otro plan sin reemplazar choca con el activo.
  await db.query(create(plan));
  await db.query('savepoint otro');
  await expect(db.query(create(randomUUID()))).rejects.toMatchObject({ code: 'PT409' });
  await db.query('rollback to otro');
  await db.query(`insert into nutrition_reviews (id, user_id, plan_id, week, answers, suggestions)
    values ('${review}', '${ANA}', '${plan}', 1, '{"signs":["dizzy"]}', '[]')`);
  await connect();
  const apply = (was: string) =>
    `select apply_nutrition_review('${review}', ${was}, '{x}', '${answers}',
      '{"by":"ana"}', '${targets}') as ok`;
  const current = `(select updated_at from nutrition_plans where id = '${plan}')`;
  const mark = async (list: string) =>
    (await db.query(`select mark_nutrition_food('${plan}', 'limon', '${list}', true) as ok`))
      .rows[0].ok;

  await actAs(BETO);
  expect(await count('nutrition_plans')).toBe(0);
  expect(await count('nutrition_reviews')).toBe(0);
  expect((await db.query(`update nutrition_plans set state = '{}'`)).rowCount).toBe(0);
  expect((await db.query('delete from nutrition_reviews')).rowCount).toBe(0);
  await denied(create(randomUUID()));
  await denied(`insert into nutrition_reviews (user_id, plan_id, week, answers, suggestions)
    values ('${BETO}', '${plan}', 2, '{}', '[]')`);
  expect(await mark('excluded')).toBe(false);
  expect((await db.query(apply('now()'))).rows[0].ok).toBe(false);

  await actAs(ANA);
  expect(await mark('excluded')).toBe(true);
  const { rows } = await db.query('select answers from nutrition_plans');
  expect(rows[0].answers).toEqual({ unavailable: [], excluded: ['limon'], favorites: [] });
  // Si el plan cambió desde que se leyó, no se aplica nada.
  await db.query('savepoint viejo');
  await expect(db.query(apply(`'2000-01-01'`))).rejects.toMatchObject({ code: 'PT409' });
  await db.query('rollback to viejo');
  expect((await db.query(apply(current))).rows[0].ok).toBe(true);
  expect((await db.query(apply(current))).rows[0].ok).toBe(false);
  expect((await db.query('select state from nutrition_plans')).rows[0].state).toEqual({
    by: 'ana',
  });
});

test('precios y preferencias del súper son solo de su dueño, ni el coach', async () => {
  const price = (user: string) => `insert into shop_prices
      (client_id, user_id, store, good, grams, loose, price, seen_on)
    values ('${FOOD}', '${user}', 'sams', 'huevo', 1500, false, 89.9, '2026-01-01')
    on conflict (user_id, client_id) do nothing`;
  // Como lo manda el Data API en un upsert: reescribe todas las columnas enviadas.
  const prefs = (user: string) => `insert into shop_prefs (user_id, prefs)
    values ('${user}', '{}')
    on conflict (user_id) do update set user_id = excluded.user_id, prefs = excluded.prefs`;
  await db.query(price(ANA));
  await db.query(price(ANA));
  await db.query(prefs(ANA));
  await db.query(prefs(ANA));
  expect(await count('shop_prices')).toBe(1);
  expect(await count('shop_prefs')).toBe(1);
  await connect();

  // BETO es el coach de ANA.
  await actAs(BETO);
  expect(await count('shop_prices')).toBe(0);
  expect(await count('shop_prefs')).toBe(0);
  expect((await db.query('delete from shop_prices')).rowCount).toBe(0);
  expect((await db.query('delete from shop_prefs')).rowCount).toBe(0);
  expect((await db.query(`update shop_prefs set prefs = '{}'`)).rowCount).toBe(0);
  expect((await db.query('update shop_prices set price = 1')).rowCount).toBe(0);
  await denied(price(ANA));
  await denied(prefs(ANA));

  await actAs(null);
  await denied('select * from shop_prices');
  await denied('select * from shop_prefs');

  await actAs(ANA);
  expect(await count('shop_prices')).toBe(1);
  await db.query(`delete from profiles where id = '${ANA}'`);
  await db.query('reset role');
  expect(await count(`shop_prices where user_id = '${ANA}'`)).toBe(0);
  expect(await count(`shop_prefs where user_id = '${ANA}'`)).toBe(0);
});

test('la IA pide permiso, cuenta los usos y nadie se los perdona', async () => {
  const take = async (task: string) =>
    (await db.query(`select take_ai_use('${task}') as left`)).rows[0].left as number;
  const refused = async (task: string, code: string) => {
    await db.query('savepoint intento');
    await expect(take(task), `${task} ${code}`).rejects.toMatchObject({ code });
    await db.query('rollback to intento');
  };
  await refused('food', 'PT403');
  expect(await count('ai_use')).toBe(0);

  await db.query(`insert into ai_access (user_id) values ('${ANA}')`);
  expect(await take('food')).toBe(29);
  expect([await take('case'), await take('case')]).toEqual([5, 4]);
  for (let left = 3; left >= 0; left -= 1) expect(await take('case')).toBe(left);
  await refused('case', 'PT429');
  // Una ayuda agotada no frena a las otras, y no se inventan tareas.
  expect(await take('food')).toBe(28);
  await refused('todo', 'PT400');
  await denied(`update ai_use set uses = 1`);
  await denied('delete from ai_use');
  await denied(`insert into ai_use (user_id, day, task, uses) values ('${ANA}', '2026-01-01', 'ask', 1)`);
  await connect();

  // BETO es el coach de ANA.
  await actAs(BETO);
  expect(await count('ai_access')).toBe(0);
  expect(await count('ai_use')).toBe(0);
  expect((await db.query('delete from ai_access')).rowCount).toBe(0);
  await denied(`insert into ai_access (user_id) values ('${ANA}')`);
  // El permiso de ANA no le sirve a él.
  await refused('food', 'PT403');

  await actAs(null);
  await denied('select * from ai_access');
  await denied('select * from ai_use');
  await denied(`select take_ai_use('food')`);

  await actAs(ANA);
  await db.query('delete from ai_access');
  await refused('ask', 'PT403');
  await db.query(`insert into ai_access (user_id) values ('${ANA}')`);
  await db.query(`delete from profiles where id = '${ANA}'`);
  await db.query('reset role');
  expect(await count(`ai_access where user_id = '${ANA}'`)).toBe(0);
  expect(await count(`ai_use where user_id = '${ANA}'`)).toBe(0);
});

test('los análisis por video son solo de su dueño, ni el coach', async () => {
  // Como lo manda el Data API en un upsert: reescribe todas las columnas enviadas.
  const save = (user: string, reps = `'[{"cm":50}]'`, client = `'${FOOD}'`) =>
    `insert into technique_sets
      (user_id, client_id, set_client_id, lift, kg, done_on, reps, thigh, updated_at)
    values ('${user}', ${client}, '${MEAL}', 'squat', 100, '2026-01-01', ${reps}, 0.9, now())
    on conflict (user_id, client_id) do update set user_id = excluded.user_id,
      client_id = excluded.client_id, set_client_id = excluded.set_client_id,
      lift = excluded.lift, kg = excluded.kg, done_on = excluded.done_on,
      reps = excluded.reps, thigh = excluded.thigh, updated_at = excluded.updated_at`;
  await db.query(save(ANA));
  await db.query(save(ANA));
  expect(await count('technique_sets')).toBe(1);
  const many = `'${JSON.stringify(Array(61).fill({}))}'`;
  for (const reps of [`'{}'`, `'1'`, `'[]'`, many]) {
    await db.query('savepoint intento');
    await expect(db.query(save(ANA, reps, 'gen_random_uuid()')), reps).rejects.toMatchObject({
      code: '23514',
    });
    await db.query('rollback to intento');
  }
  await connect();

  // BETO es el coach de ANA.
  await actAs(BETO);
  expect(await count('technique_sets')).toBe(0);
  await denied(save(ANA));
  expect((await db.query('update technique_sets set kg = 1')).rowCount).toBe(0);
  expect((await db.query('delete from technique_sets')).rowCount).toBe(0);

  await actAs(null);
  await denied('select * from technique_sets');

  await actAs(ANA);
  expect((await db.query('select kg from technique_sets')).rows).toEqual([{ kg: '100' }]);
  await db.query(`delete from profiles where id = '${ANA}'`);
  await db.query('reset role');
  expect(await count(`technique_sets where user_id = '${ANA}'`)).toBe(0);
});

test('las metas son solo de su dueño, una por levantamiento, ni el coach', async () => {
  // Como lo manda el Data API en un upsert: reescribe todas las columnas enviadas.
  const save = (user: string, lift = 'squat', due = '2026-06-01') =>
    `insert into lift_goals (user_id, lift, target_kg, due_on, set_on, updated_at)
    values ('${user}', '${lift}', 180, '${due}', '2026-01-01', now())
    on conflict (user_id, lift) do update set user_id = excluded.user_id, lift = excluded.lift,
      target_kg = excluded.target_kg, due_on = excluded.due_on, set_on = excluded.set_on,
      updated_at = excluded.updated_at`;
  await db.query(save(ANA));
  await db.query(save(ANA));
  await db.query(save(ANA, 'bench'));
  expect(await count('lift_goals')).toBe(2);
  // Ni un levantamiento que no existe ni una fecha que no es después.
  for (const wrong of [save(ANA, 'press'), save(ANA, 'squat', '2026-01-01')]) {
    await db.query('savepoint intento');
    await expect(db.query(wrong)).rejects.toMatchObject({ code: '23514' });
    await db.query('rollback to intento');
  }
  await connect();

  // BETO es el coach de ANA.
  await actAs(BETO);
  expect(await count('lift_goals')).toBe(0);
  await denied(save(ANA));
  expect((await db.query('update lift_goals set target_kg = 1')).rowCount).toBe(0);
  expect((await db.query('delete from lift_goals')).rowCount).toBe(0);

  await actAs(null);
  await denied('select * from lift_goals');

  await actAs(ANA);
  expect(await count('lift_goals where target_kg = 180')).toBe(2);
  await db.query(`delete from profiles where id = '${ANA}'`);
  await db.query('reset role');
  expect(await count(`lift_goals where user_id = '${ANA}'`)).toBe(0);
});

test('los topes no se leen ni se tocan a mano, y cada quien gasta solo el suyo', async () => {
  const take = async () => (await db.query(`select take_request('export') as left`)).rows[0].left;
  const forbidden = async () => {
    await denied('select * from request_use');
    await denied(`insert into request_use values ('${ANA}', current_date, 'export', 1)`);
    await denied('update request_use set uses = 1');
    await denied('delete from request_use');
  };
  expect(await take()).toBe(19);
  await forbidden();

  await actAs(BETO);
  expect(await take()).toBe(19);
  await forbidden();
  // La función no recibe a quién cobrarle: Beto lo gasta todo y a Ana no le toca.
  for (let i = 18; i >= 0; i--) expect(await take()).toBe(i);
  await db.query('savepoint intento');
  await expect(take()).rejects.toMatchObject({ code: 'PT429' });
  await db.query('rollback to intento');
  await expect(db.query(`select take_request('sets')`)).rejects.toMatchObject({ code: 'PT400' });
  await db.query('rollback to intento');
  await actAs(ANA);
  expect(await take()).toBe(18);

  await actAs(null);
  await denied('select * from request_use');
  await denied(`select take_request('export')`);
});

test('el coach lee lo que se acepta al conectar, y no escribe calorías ni check-ins', async () => {
  await db.query(`
    insert into body_measurements (user_id, log_date, metric, value_cm)
      values ('${ANA}', '2026-01-01', 'cintura', 80);
    insert into progress_photos (user_id, log_date, storage_path, side)
      values ('${ANA}', '2026-01-01', '${ANA}/x.jpg', 'front');
    insert into water_logs (user_id, log_date, ml) values ('${ANA}', '2026-01-01', 500);`);
  await connect();
  await actAs(BETO);
  expect(await count('body_weight_logs')).toBe(1);
  expect(await count('profiles')).toBe(2);
  // Las suyas; las de Ana, no.
  expect(await count('nutrition_targets')).toBe(3);
  for (const table of ['body_measurements', 'progress_photos', 'water_logs']) {
    expect(await count(table), table).toBe(0);
  }
  expect((await db.query(`update nutrition_targets set kcal = 500 where user_id = '${ANA}'`)).rowCount).toBe(0);
  await denied(`insert into nutrition_targets (user_id, applies_to, kcal, protein_g, carbs_g, fat_g)
    values ('${ANA}', 'default', 500, 1, 1, 1)`);
  await denied(checkIn);
  await actAs(ANA);
  await db.query(checkIn);
  await fails(checkIn, '23505');
});

test('la comida llega al coach en cuentas, y sin calorías si come por porciones', async () => {
  const { rows } = await db.query(`insert into foods (user_id, name, serving_g, kcal, protein_g, carbs_g, fat_g)
    values ('${ANA}', 'Avena de casa', 100, 380, 13, 60, 7) returning id`);
  await db.query(`
    insert into food_logs (client_id, user_id, food_id, log_date, meal, servings, kcal, protein_g, carbs_g, fat_g, deleted_at)
    values (gen_random_uuid(), '${ANA}', '${rows[0].id}', '2026-01-05', 'cena', 1, 1000, 50, 1, 1, null),
           (gen_random_uuid(), '${ANA}', '${rows[0].id}', '2026-01-05', 'comida', 1, 1000, 50, 1, 1, null),
           (gen_random_uuid(), '${ANA}', '${rows[0].id}', '2026-01-06', 'cena', 1, 900, 10, 1, 1, now()),
           (gen_random_uuid(), '${ANA}', '${rows[0].id}', '2026-01-07', 'cena', 1, 300, 10, 1, 1, null);`);
  const food = async () => (await db.query(`select * from athlete_food('${ANA}', '2026-01-01', '2026-01-07')`)).rows[0];
  await connect();
  await actAs(BETO);
  expect(await count('food_logs')).toBe(0);
  // El día de hoy (el último) va a medias: cuenta como anotado, no para el promedio.
  expect(await food()).toEqual({ days: 2, kcal: 2000, protein_g: 100 });
  await actAs(ANA);
  await db.query(`insert into nutrition_plans (id, user_id, status, started_on, answers, state)
    values (gen_random_uuid(), '${ANA}', 'active', '2026-01-01', '{"tracking": "portions"}', '{}')`);
  await actAs(BETO);
  expect(await food()).toEqual({ days: 2, kcal: null, protein_g: null });
  await actAs(CARO);
  await db.query('select ensure_profile()');
  expect(await food()).toEqual({ days: 0, kcal: null, protein_g: null });
});

test('lo que borró no lo ve su coach', async () => {
  await connect();
  await actAs(BETO);
  expect(await count('workout_sessions')).toBe(1);
  await actAs(ANA);
  await db.query('update workout_sessions set deleted_at = now()');
  await actAs(BETO);
  expect(await count('workout_sessions')).toBe(0);
});

test('el código solo lo lee su dueño, y con él hay un coach a la vez', async () => {
  await actAs(CARO);
  await db.query('select ensure_profile()');
  const caros = (await db.query('select coach_code(false) as code')).rows[0].code;
  await actAs(BETO);
  CODE = (await db.query('select coach_code(false) as code')).rows[0].code;
  await fails(`select join_coach('${CODE}')`, 'PT400');
  // Nadie elige su código: podría ocupar uno que otro coach ya cambió.
  expect(CODE).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
  const old = CODE;
  CODE = (await db.query('select coach_code(true) as code')).rows[0].code;
  expect(CODE).not.toBe(old);
  expect((await db.query('select coach_code(false) as code')).rows[0].code).toBe(CODE);
  await denied(`update coach_codes set code = '${old}'`);

  await actAs(ANA);
  expect(await count('coach_codes')).toBe(0);
  await denied(`insert into coach_codes (coach_id, code) values ('${BETO}', 'ANAQ2345')`);
  expect((await db.query(`select coach_name_of('${CODE}') as name`)).rows[0].name).toBeTruthy();
  await fails(`select join_coach('ZZZZ2222')`, 'PT404');
  const join = async () => (await db.query(`select join_coach('${CODE}') as id`)).rows[0].id;
  const link = await join();
  expect(await join()).toBe(link);
  await fails(`select join_coach('${caros}')`, 'PT409');
  await fails(`select set_checkin_day('${ANA}', 0, '2026-01-01')`, 'PT403');

  await actAs(BETO);
  await db.query(`select set_checkin_day('${ANA}', 2, '2026-01-01')`);
  await actAs(CARO);
  await fails(`select set_checkin_day('${ANA}', 2, '2026-01-01')`, 'PT403');

  await actAs(ANA);
  const mine = async () => (await db.query('select link_id, schedule from my_coach()')).rows;
  expect(await mine()).toEqual([{ link_id: link, schedule: { day: 2, since: '2026-01-01' } }]);
  await db.query(`update coach_clients set status = 'former'`);
  expect(await mine()).toEqual([]);
  // Volver usa el mismo vínculo, sin el día de antes.
  expect(await join()).toBe(link);
  expect(await mine()).toEqual([{ link_id: link, schedule: {} }]);
});
