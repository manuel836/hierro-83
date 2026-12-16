-- Hierro 83 — Supabase migration 0002_seed.sql
-- Copia VERIFICADA de replica/seed.sql (16 dic 2026): cuerpo idéntico,
-- solo cambia este encabezado. Fuente de verdad: replica/seed.sql.
-- Correr UNA SOLA VEZ, en base fresca, DESPUÉS de 0001_init.sql.
-- UUID placeholder del perfil 00000000-0000-4000-8000-000000000001:
-- NO es un usuario real. Al primer signup la app crea el perfil real
-- (id = auth.uid()) y re-apunta las filas semilla a ese id.
-- NO enviar el placeholder como usuario real a producción.

-- Hierro 83 — seed data. Run ONCE, on a fresh database, after 0001_init.sql.
-- ALL data here is Manuel's own: exercises from his powerlifting plan,
-- foods and values from his nutrition plan v3.1
-- (~/workspace/nutrition-plan-manuel/PLAN_NUTRICION_BORRADOR.md §4).
-- NOTHING comes from Tracked: no Tracked foods, no Tracked copy, no
-- Tracked users. Values are the plan's own unit values; kcal is
-- Atwater (4/4/9) from those macros, rounded to 2 decimals.
--
-- PLACEHOLDER PROFILE: '00000000-0000-4000-8000-000000000001' stands
-- in for Manuel's real Supabase Auth id. On first signup the app
-- creates the real profile (id = auth.uid()) and re-points these
-- seed rows (templates, targets, weight) to it. Do NOT ship the
-- placeholder as a real user. Shared rows (exercises, foods with
-- user_id null, gym) need no profile and are safe as-is.

-- Infinity Gym, Lázaro Cárdenas (Manuel's gym, from his plan).
insert into gyms (id, user_id, name, city, equipment, is_public)
values (gen_random_uuid(), null, 'Infinity Gym', 'Lázaro Cárdenas',
  array['rack', 'barra', 'banca', 'mancuernas', 'polea', 'prensa', 'discos'],
  true)
on conflict do nothing;

-- Placeholder profile for Manuel (see header). Replace id on first signup.
insert into profiles (id, name, email, units, language)
values ('00000000-0000-4000-8000-000000000001', 'Manuel', 'manuel@ejemplo.local', 'kg', 'es')
on conflict (id) do nothing;

-- Nutrition targets, plan v3.1: 2,600 kcal, 200 P / 270 C / 80 F.
-- Rest day uses the plan's Option B carb-cycling value (§5):
-- 2,335 kcal, 200 P / 215 C / 75 F. Training day = default.
insert into nutrition_targets (user_id, applies_to, kcal, protein_g, carbs_g, fat_g, adaptive)
values
  ('00000000-0000-4000-8000-000000000001', 'default', 2600, 200, 270, 80, false),
  ('00000000-0000-4000-8000-000000000001', 'training', 2600, 200, 270, 80, false),
  ('00000000-0000-4000-8000-000000000001', 'rest', 2335, 200, 215, 75, false)
on conflict do nothing;

-- Starting weight, plan v3.1: 90 kg. Goal 83 kg lives in the app
-- (PRODUCT.md), not as a second row: the trend is 90 -> 83.
insert into body_weight_logs (user_id, log_date, weight_kg, source)
values ('00000000-0000-4000-8000-000000000001', '2026-12-14', 90.00, 'manual')
on conflict do nothing;

-- Exercise library (shared, user_id null). The first three are
-- Manuel's competition lifts, with his 1RM from the plan v3.1
-- (sentadilla 160, banca 120 sin pausa, peso muerto 170 kg).
-- The rest are standard accessories; all are editable in the app.
insert into exercises (user_id, name, muscle_groups, equipment, unilateral) values
  (null, 'Sentadilla trasera con barra', array['piernas', 'glúteos'], array['barra', 'rack'], false),
  (null, 'Press de banca', array['pecho', 'tríceps'], array['barra', 'banca'], false),
  (null, 'Peso muerto convencional', array['espalda', 'piernas', 'glúteos'], array['barra'], false),
  (null, 'Sentadilla frontal', array['piernas', 'glúteos'], array['barra', 'rack'], false),
  (null, 'Peso muerto rumano', array['isquiotibiales', 'glúteos'], array['barra'], false),
  (null, 'Press militar con barra', array['hombros', 'tríceps'], array['barra'], false),
  (null, 'Press inclinado con barra', array['pecho', 'tríceps'], array['barra', 'banca'], false),
  (null, 'Remo con barra', array['espalda', 'bíceps'], array['barra'], false),
  (null, 'Dominadas', array['espalda', 'bíceps'], array['barra dominadas'], false),
  (null, 'Jalón al pecho', array['espalda', 'bíceps'], array['polea'], false),
  (null, 'Prensa de pierna', array['piernas', 'glúteos'], array['prensa'], false),
  (null, 'Hip thrust', array['glúteos', 'isquiotibiales'], array['barra', 'banca'], false),
  (null, 'Curl con barra', array['bíceps'], array['barra'], false),
  (null, 'Extensión de tríceps en polea', array['tríceps'], array['polea'], false),
  (null, 'Elevaciones laterales', array['hombros'], array['mancuernas'], false),
  (null, 'Plancha', array['core'], array['suelo'], false)
on conflict do nothing;

-- Starter templates (Manuel's, editable seed — targets are a starting
-- point, NOT his programme: his exact sets/reps live in his training
-- plan, not in the nutrition plan, and he adjusts them in the app).
insert into workout_templates (user_id, folder, name)
values
  ('00000000-0000-4000-8000-000000000001', 'Powerlifting', 'Día A — Sentadilla'),
  ('00000000-0000-4000-8000-000000000001', 'Powerlifting', 'Día B — Banca'),
  ('00000000-0000-4000-8000-000000000001', 'Powerlifting', 'Día C — Peso muerto')
on conflict do nothing;

insert into template_exercises (template_id, exercise_id, position, target_sets, target_rep_min, target_rep_max, target_rir, target_rest_s)
select t.id, e.id, 0, 4, 3, 6, 2, 240
from workout_templates t, exercises e
where t.name = 'Día A — Sentadilla' and e.name = 'Sentadilla trasera con barra'
on conflict do nothing;
insert into template_exercises (template_id, exercise_id, position, target_sets, target_rep_min, target_rep_max, target_rir, target_rest_s)
select t.id, e.id, 1, 3, 8, 12, 2, 120
from workout_templates t, exercises e
where t.name = 'Día A — Sentadilla' and e.name = 'Prensa de pierna'
on conflict do nothing;
insert into template_exercises (template_id, exercise_id, position, target_sets, target_rep_min, target_rep_max, target_rir, target_rest_s)
select t.id, e.id, 2, 3, 8, 12, 2, 120
from workout_templates t, exercises e
where t.name = 'Día A — Sentadilla' and e.name = 'Hip thrust'
on conflict do nothing;
insert into template_exercises (template_id, exercise_id, position, target_sets, target_rep_min, target_rep_max, target_rir, target_rest_s)
select t.id, e.id, 0, 4, 3, 6, 2, 240
from workout_templates t, exercises e
where t.name = 'Día B — Banca' and e.name = 'Press de banca'
on conflict do nothing;
insert into template_exercises (template_id, exercise_id, position, target_sets, target_rep_min, target_rep_max, target_rir, target_rest_s)
select t.id, e.id, 1, 3, 8, 12, 2, 120
from workout_templates t, exercises e
where t.name = 'Día B — Banca' and e.name = 'Press inclinado con barra'
on conflict do nothing;
insert into template_exercises (template_id, exercise_id, position, target_sets, target_rep_min, target_rep_max, target_rir, target_rest_s)
select t.id, e.id, 2, 3, 8, 12, 2, 120
from workout_templates t, exercises e
where t.name = 'Día B — Banca' and e.name = 'Press militar con barra'
on conflict do nothing;
insert into template_exercises (template_id, exercise_id, position, target_sets, target_rep_min, target_rep_max, target_rir, target_rest_s)
select t.id, e.id, 0, 4, 3, 6, 2, 240
from workout_templates t, exercises e
where t.name = 'Día C — Peso muerto' and e.name = 'Peso muerto convencional'
on conflict do nothing;
insert into template_exercises (template_id, exercise_id, position, target_sets, target_rep_min, target_rep_max, target_rir, target_rest_s)
select t.id, e.id, 1, 3, 8, 12, 2, 120
from workout_templates t, exercises e
where t.name = 'Día C — Peso muerto' and e.name = 'Peso muerto rumano'
on conflict do nothing;
insert into template_exercises (template_id, exercise_id, position, target_sets, target_rep_min, target_rep_max, target_rir, target_rest_s)
select t.id, e.id, 2, 3, 6, 10, 2, 120
from workout_templates t, exercises e
where t.name = 'Día C — Peso muerto' and e.name = 'Remo con barra'
on conflict do nothing;

-- Foods from plan v3.1 §4 unit values (per serving shown).
-- serving_g / kcal / P / C / F — all from Manuel's own plan.
insert into foods (user_id, name, source, serving_g, kcal, protein_g, carbs_g, fat_g) values
  (null, 'Huevo entero', 'seed', 50, 71.00, 6.0, 0.5, 5.0),
  (null, 'Tortilla de maíz', 'seed', 30, 62.50, 1.5, 13.0, 0.5),
  (null, 'Frijoles cocidos', 'seed', 100, 121.00, 8.0, 20.0, 1.0),
  (null, 'Arroz blanco cocido', 'seed', 100, 124.70, 2.5, 28.0, 0.3),
  (null, 'Pechuga de pollo cocida', 'seed', 100, 156.40, 31.0, 0.0, 3.6),
  (null, 'Atún en agua drenado', 'seed', 100, 113.00, 26.0, 0.0, 1.0),
  (null, 'Bistec magro cocido', 'seed', 100, 149.00, 26.0, 0.0, 5.0),
  (null, 'Pierna-muslo cocido sin piel', 'seed', 100, 176.00, 26.0, 0.0, 8.0),
  (null, 'Requesón', 'seed', 100, 100.00, 13.0, 3.0, 4.0),
  (null, 'Cacahuate natural', 'seed', 25, 152.30, 6.4, 4.0, 12.3),
  (null, 'Aguacate', 'seed', 30, 52.40, 0.6, 2.6, 4.4),
  (null, 'Plátano', 'seed', 100, 99.10, 1.1, 23.0, 0.3),
  (null, 'Ensalada (jitomate, lechuga, pepino)', 'seed', 150, 30.30, 1.4, 5.5, 0.3),
  (null, 'Aceite vegetal', 'seed', 5, 41.40, 0.0, 0.0, 4.6)
on conflict do nothing;
