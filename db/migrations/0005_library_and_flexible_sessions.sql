-- Hierro 83 — 0005: biblioteca ilustrada y sesiones flexibles.

-- 1. Ficha del ejercicio. La biblioteca compartida (user_id null) la
-- carga scripts/import-repdb.mjs; `slug` es el id de RepDB. Los datos no
-- van en el repositorio: su licencia permite usarlos dentro de la app,
-- con crédito visible, pero no republicarlos como base de datos.
alter table public.exercises
  -- Solo la biblioteca lleva slug: si no, una cuenta podría ocuparlo.
  add column slug text unique check (slug is null or user_id is null),
  add column category text not null default 'strength'
    check (category in ('strength', 'cardio', 'stretching', 'plyometrics', 'olympic')),
  add column difficulty text
    check (difficulty in ('beginner', 'intermediate', 'advanced')),
  add column mechanic text check (mechanic in ('compound', 'isolation')),
  add column is_bodyweight boolean not null default false,
  -- Ids de músculo de lib/exercises/muscles.ts.
  add column primary_muscles text[] not null default '{}',
  add column secondary_muscles text[] not null default '{}',
  add column description text not null default '',
  add column instructions text[] not null default '{}',
  add column tips text[] not null default '{}',
  -- Claves en el bucket exercise-images: posición inicial y final.
  add column image_start text,
  add column image_end text;

-- 2. Rutinas: superseries (mismo número = se hacen seguidos) y notas.
alter table public.template_exercises
  add column superset int check (superset between 1 and 20),
  add column notes text not null default '' check (char_length(notes) <= 500);

-- 3. Tipo de serie. El calentamiento sigue en is_warmup.
alter table public.sets
  add column set_type text not null default 'normal'
    check (set_type in ('normal', 'drop', 'failure'));

-- 4. Ejercicios de una sesión. Al empezar se copian de la plantilla y
-- después se pueden añadir, quitar o cambiar sin tocar la plantilla. Una
-- sesión anterior a esta tabla no tiene filas: se usa su plantilla.
create table public.session_exercises (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  position int not null default 0 check (position >= 0),
  superset int check (superset between 1 and 20),
  target_sets int check (target_sets between 1 and 20),
  target_rep_min int check (target_rep_min between 1 and 100),
  target_rep_max int check (target_rep_max between 1 and 100),
  target_rir int check (target_rir between 0 and 10),
  target_rest_s int check (target_rest_s between 0 and 900),
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  unique (session_id, exercise_id)
);
create index on public.session_exercises (session_id, position);
alter table public.session_exercises enable row level security;
grant select, insert, update, delete on public.session_exercises to authenticated;
create policy "session_exercises own via session" on public.session_exercises
  for all to authenticated
  using (exists (
    select 1 from public.workout_sessions s
    where s.id = session_exercises.session_id and s.user_id = auth.uid()
  ))
  with check (
    exists (
      select 1 from public.workout_sessions s
      where s.id = session_exercises.session_id and s.user_id = auth.uid()
    )
    and exists (
      select 1 from public.exercises e where e.id = session_exercises.exercise_id
    )
  );
create policy "session_exercises coach reads" on public.session_exercises
  for select to authenticated using (exists (
    select 1 from public.workout_sessions s
    where s.id = session_exercises.session_id
      and public.is_active_coach(auth.uid(), s.user_id)
  ));
