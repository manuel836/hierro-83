-- Hierro 83 — Supabase migration 0001_init.sql
-- Copia VERIFICADA de replica/schema.sql (16 dic 2026): cuerpo idéntico,
-- solo cambia este encabezado. Fuente de verdad: replica/schema.sql.
-- Orden de aplicación: 0001 primero, luego 0002_seed.sql, en el SQL
-- editor de Supabase o con `supabase db push`.
-- 23 tablas, RLS en 23/23, 45 policies, extensiones pgcrypto + citext.
-- NO correr dos veces en la misma base (create table sin IF NOT EXISTS).

-- Hierro 83 — first migration 0001_init.sql
-- Clon clean-room de Tracked: solo funcionalidad y flujo, nada de
-- su marca, base de alimentos ni código.
-- Postgres on Supabase. Times are timestamptz, stored in UTC.
-- Dates of logs are local dates (America/Mexico_City) in `date`.
-- No money in v1 (no payments, no Marketplace).
-- RLS on every table. Base rule: auth.uid() = user_id.
-- Coach access only via an ACTIVE coach_clients row.
-- Sync: client_id (device-generated uuid) makes push idempotent.

create extension if not exists pgcrypto;
create extension if not exists citext;

-- Profiles. id IS the Supabase Auth user id (auth.users.id):
-- on signup the app inserts the profile row with id = auth.uid().
-- Every other table's user_id is profiles.id, so RLS
-- auth.uid() = user_id is correct everywhere. Never set id by client
-- input; the server takes it from the session.
create table profiles (
  id uuid primary key,
  name text not null,
  email citext not null unique,
  units text not null default 'kg' check (units in ('kg', 'lb')),
  language text not null default 'es' check (language in ('es', 'en')),
  gym_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Gyms. Seed: Infinity Gym (Manuel). Public read; a user may add their own gym.
create table gyms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  name text not null,
  city text not null default 'Lázaro Cárdenas',
  equipment text[] not null default '{}',
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on gyms (name);

alter table profiles
  add constraint profiles_gym_fk
  foreign key (gym_id) references gyms(id) on delete set null;

-- Exercises. user_id null = library exercise (seed, shared);
-- user_id set = custom exercise, only its owner sees it.
create table exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade,
  name text not null,
  muscle_groups text[] not null default '{}',
  equipment text[] not null default '{}',
  unilateral boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on exercises (user_id, name);

create table workout_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  folder text not null default '',
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on workout_templates (user_id, folder, name);

create table template_exercises (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references workout_templates(id) on delete cascade,
  exercise_id uuid not null references exercises(id) on delete restrict,
  position int not null default 0 check (position >= 0),
  target_sets int check (target_sets between 1 and 20),
  target_rep_min int check (target_rep_min between 1 and 100),
  target_rep_max int check (target_rep_max between 1 and 100),
  target_rir int check (target_rir between 0 and 10),
  target_rest_s int check (target_rest_s between 0 and 900),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint target_rep_order check (target_rep_min is null or target_rep_max is null or target_rep_min <= target_rep_max)
);
create index on template_exercises (template_id, position);

create table workout_sessions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  user_id uuid not null references profiles(id) on delete cascade,
  template_id uuid references workout_templates(id) on delete set null,
  program_day_id uuid,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  status text not null default 'active'
    check (status in ('active', 'paused', 'completed', 'abandoned')),
  notes text not null default '',
  survey_pre jsonb not null default '{}',
  survey_post jsonb not null default '{}',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ended_after_started check (ended_at is null or ended_at >= started_at)
);
create index on workout_sessions (user_id, started_at);
create index on workout_sessions (user_id, status, started_at);
-- One active session per user, enforced in the database, not the UI.
create unique index sessions_one_active_per_user
  on workout_sessions (user_id) where status = 'active';

-- Sets. user_id is denormalised so RLS and indexes do not need a join.
-- Warmup sets never count for PRs or volume (enforced in the API + PR job).
create table sets (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  session_id uuid not null references workout_sessions(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  exercise_id uuid not null references exercises(id) on delete restrict,
  set_index int not null check (set_index >= 0),
  side text not null default 'both' check (side in ('both', 'left', 'right')),
  weight_kg numeric(7, 2) not null default 0 check (weight_kg >= 0),
  reps int not null default 0 check (reps between 0 and 1000),
  rir int check (rir between 0 and 10),
  is_warmup boolean not null default false,
  notes text not null default '',
  video_url text,
  is_pr boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on sets (session_id, set_index);
create index on sets (user_id, exercise_id, created_at);
create index on sets (exercise_id, created_at);

-- Programs (periodised). Tables exist in v1; full programme UI is v1.5.
-- user_id = athlete who follows it; coach_id = creator (nullable, self-programmed).
create table programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  coach_id uuid references profiles(id) on delete set null,
  name text not null,
  weeks int not null check (weeks between 1 and 52),
  status text not null default 'active'
    check (status in ('active', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on programs (user_id, status);
create index on programs (coach_id, status);

create table program_days (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references programs(id) on delete cascade,
  week int not null check (week >= 1),
  day int not null check (day between 1 and 7),
  template_id uuid references workout_templates(id) on delete set null,
  title text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on program_days (program_id, week, day);

alter table workout_sessions
  add constraint sessions_program_day_fk
  foreign key (program_day_id) references program_days(id) on delete set null;

-- Personal records: one best row per (user, exercise, rep_range).
-- Recomputed server-side when a set is saved; the screen only displays it.
create table personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  exercise_id uuid not null references exercises(id) on delete cascade,
  rep_range text not null check (rep_range in ('1', '2-3', '4-6', '7-10', '11+')),
  weight_kg numeric(7, 2) not null check (weight_kg > 0),
  reps int not null check (reps between 1 and 1000),
  session_id uuid references workout_sessions(id) on delete set null,
  achieved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on personal_records (exercise_id, achieved_at);
create index on personal_records (user_id, exercise_id, achieved_at);
create unique index prs_one_per_user_exercise_range
  on personal_records (user_id, exercise_id, rep_range);

-- Foods. user_id null = seed food (Manuel's plan v3.1, shared);
-- user_id set = custom food, only its owner sees it.
-- Macros are per serving_g as stored; kcal is stored, not recomputed
-- on read, so a corrected portion recomputes from these stored values.
create table foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete cascade,
  name text not null,
  source text not null default 'custom'
    check (source in ('custom', 'seed', 'barcode')),
  barcode text,
  serving_g numeric(7, 2) not null check (serving_g > 0),
  kcal numeric(7, 2) not null check (kcal >= 0),
  protein_g numeric(7, 2) not null check (protein_g >= 0),
  carbs_g numeric(7, 2) not null check (carbs_g >= 0),
  fat_g numeric(7, 2) not null check (fat_g >= 0),
  micronutrients jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on foods (user_id, name);

create table food_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique,
  user_id uuid not null references profiles(id) on delete cascade,
  food_id uuid not null references foods(id) on delete restrict,
  log_date date not null,
  meal text not null check (meal in ('desayuno', 'comida', 'pre-entreno', 'cena', 'snack', 'otro')),
  servings numeric(7, 2) not null check (servings > 0),
  kcal numeric(7, 2) not null check (kcal >= 0),
  protein_g numeric(7, 2) not null check (protein_g >= 0),
  carbs_g numeric(7, 2) not null check (carbs_g >= 0),
  fat_g numeric(7, 2) not null check (fat_g >= 0),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on food_logs (user_id, log_date);
create index on food_logs (user_id, log_date, meal);

-- Nutrition targets: one per user per day-type.
create table nutrition_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  applies_to text not null default 'default'
    check (applies_to in ('default', 'training', 'rest')),
  kcal numeric(7, 2) not null check (kcal between 500 and 10000),
  protein_g numeric(7, 2) not null check (protein_g >= 0),
  carbs_g numeric(7, 2) not null check (carbs_g >= 0),
  fat_g numeric(7, 2) not null check (fat_g >= 0),
  adaptive boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index targets_one_per_user_daytype
  on nutrition_targets (user_id, applies_to);

-- Body weight: one row per user per day; a second weigh-in updates it.
create table body_weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  log_date date not null,
  weight_kg numeric(5, 2) not null check (weight_kg between 30 and 300),
  source text not null default 'manual' check (source in ('manual', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on body_weight_logs (user_id, log_date);
create unique index weight_one_per_user_day
  on body_weight_logs (user_id, log_date);

create table body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  log_date date not null,
  metric text not null check (metric in ('cintura', 'cadera', 'pecho', 'brazo', 'muslo', 'cuello')),
  value_cm numeric(6, 2) not null check (value_cm between 10 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on body_measurements (user_id, log_date, metric);

create table progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  log_date date not null,
  storage_path text not null,
  side text not null check (side in ('front', 'side', 'back')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on progress_photos (user_id, log_date);

create table cardio_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  session_id uuid references workout_sessions(id) on delete set null,
  log_date date not null,
  type text not null default 'caminata',
  duration_min int not null check (duration_min between 0 and 1440),
  distance_km numeric(7, 2) check (distance_km >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on cardio_logs (user_id, log_date);

create table sleep_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  log_date date not null,
  sleep_hours numeric(4, 2) check (sleep_hours between 0 and 24),
  readiness_score int check (readiness_score between 0 and 100),
  source text not null default 'manual' check (source in ('manual', 'import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on sleep_logs (user_id, log_date);

-- Water: one total row per user per day (T12); adding ml accumulates it.
create table water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  log_date date not null,
  ml int not null check (ml between 0 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on water_logs (user_id, log_date);
create unique index water_one_per_user_day
  on water_logs (user_id, log_date);

-- Coaching, personal frame. coach_id <> client_id; one active link.
create table coach_clients (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references profiles(id) on delete cascade,
  client_id uuid not null references profiles(id) on delete cascade,
  status text not null default 'active'
    check (status in ('active', 'archived', 'former')),
  checkin_schedule jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint coach_is_not_client check (coach_id <> client_id)
);
create index on coach_clients (coach_id, status);
create index on coach_clients (client_id, status);
create unique index coach_clients_one_active
  on coach_clients (coach_id, client_id) where status = 'active';

create table session_reviews (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references workout_sessions(id) on delete cascade,
  -- coach_id nullable + SET NULL (T14): al borrar el perfil del coach,
  -- la revisión anonimizada se conserva para el historial del cliente
  -- sin su identidad; antes era NOT NULL + CASCADE y el borrado del
  -- perfil la eliminaba, anulando la anonimización de deleteMe.
  coach_id uuid references profiles(id) on delete set null,
  client_id uuid not null references profiles(id) on delete cascade,
  feedback text not null default '',
  next_session_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on session_reviews (session_id, created_at);
create index on session_reviews (client_id, created_at);

create table check_ins (
  id uuid primary key default gen_random_uuid(),
  coach_client_id uuid not null references coach_clients(id) on delete cascade,
  client_id uuid not null references profiles(id) on delete cascade,
  coach_id uuid not null references profiles(id) on delete cascade,
  due_date date not null,
  answers jsonb not null default '{}',
  photo_path text,
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'missed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on check_ins (coach_client_id, due_date, status);
create index on check_ins (client_id, due_date);

create table coach_messages (
  id uuid primary key default gen_random_uuid(),
  coach_client_id uuid not null references coach_clients(id) on delete cascade,
  sender_id uuid not null references profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on coach_messages (coach_client_id, created_at);

-- Row level security. Enable on every table.
alter table profiles enable row level security;
alter table gyms enable row level security;
alter table exercises enable row level security;
alter table workout_templates enable row level security;
alter table template_exercises enable row level security;
alter table workout_sessions enable row level security;
alter table sets enable row level security;
alter table programs enable row level security;
alter table program_days enable row level security;
alter table personal_records enable row level security;
alter table foods enable row level security;
alter table food_logs enable row level security;
alter table nutrition_targets enable row level security;
alter table body_weight_logs enable row level security;
alter table body_measurements enable row level security;
alter table progress_photos enable row level security;
alter table cardio_logs enable row level security;
alter table sleep_logs enable row level security;
alter table water_logs enable row level security;
alter table coach_clients enable row level security;
alter table session_reviews enable row level security;
alter table check_ins enable row level security;
alter table coach_messages enable row level security;

-- Helper: is this auth user the active coach of this client?
-- Used by coach SELECT policies below. Keep it SECURITY DEFINER
-- with a fixed search_path; it only reads coach_clients.
create or replace function public.is_active_coach(p_coach uuid, p_client uuid)
returns boolean
language sql
security definer
set search_path = public
stable as $$
  select exists (
    select 1 from public.coach_clients
    where coach_id = p_coach and client_id = p_client and status = 'active'
  );
$$;

-- Profiles: own row full access; active coach may read the client profile.
create policy "profiles own all" on profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "profiles coach reads client" on profiles
  for select using (public.is_active_coach(auth.uid(), id));

-- Gyms: public seed gyms readable by any authenticated user; own gyms writable.
create policy "gyms read" on gyms
  for select using (is_public = true or user_id = auth.uid());
create policy "gyms own write" on gyms
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Exercises / foods: seed rows (user_id null) readable by all; own rows full access.
create policy "exercises read" on exercises
  for select using (user_id is null or user_id = auth.uid());
create policy "exercises own write" on exercises
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "foods read" on foods
  for select using (user_id is null or user_id = auth.uid());
create policy "foods own write" on foods
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Owner-only tables (coach read added where the coach needs it).
-- Macro pattern per table: "own all" + (where listed) "coach reads".
create policy "templates own all" on workout_templates
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "template_exercises own via template" on template_exercises
  for all using (exists (
    select 1 from workout_templates t
    where t.id = template_exercises.template_id and t.user_id = auth.uid()
  )) with check (exists (
    select 1 from workout_templates t
    where t.id = template_exercises.template_id and t.user_id = auth.uid()
  ));

create policy "sessions own all" on workout_sessions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "sessions coach reads" on workout_sessions
  for select using (public.is_active_coach(auth.uid(), user_id));
create policy "sets own all" on sets
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "sets coach reads" on sets
  for select using (public.is_active_coach(auth.uid(), user_id));

create policy "programs own all" on programs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "programs coach writes own" on programs
  for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
create policy "program_days own via program" on program_days
  for all using (exists (
    select 1 from programs p
    where p.id = program_days.program_id
      and (p.user_id = auth.uid() or p.coach_id = auth.uid())
  )) with check (exists (
    select 1 from programs p
    where p.id = program_days.program_id
      and (p.user_id = auth.uid() or p.coach_id = auth.uid())
  ));

create policy "prs own read" on personal_records
  for select using (user_id = auth.uid());
create policy "prs coach reads" on personal_records
  for select using (public.is_active_coach(auth.uid(), user_id));
-- PRs are written server-side only (service role); no client INSERT/UPDATE/DELETE.

create policy "food_logs own all" on food_logs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "food_logs coach reads" on food_logs
  for select using (public.is_active_coach(auth.uid(), user_id));
create policy "targets own all" on nutrition_targets
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "targets coach reads" on nutrition_targets
  for select using (public.is_active_coach(auth.uid(), user_id));
create policy "targets coach writes" on nutrition_targets
  for all using (public.is_active_coach(auth.uid(), user_id))
  with check (public.is_active_coach(auth.uid(), user_id));
create policy "weight own all" on body_weight_logs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "weight coach reads" on body_weight_logs
  for select using (public.is_active_coach(auth.uid(), user_id));
create policy "measurements own all" on body_measurements
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "measurements coach reads" on body_measurements
  for select using (public.is_active_coach(auth.uid(), user_id));
create policy "photos own all" on progress_photos
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "photos coach reads" on progress_photos
  for select using (public.is_active_coach(auth.uid(), user_id));
create policy "cardio own all" on cardio_logs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "cardio coach reads" on cardio_logs
  for select using (public.is_active_coach(auth.uid(), user_id));
create policy "sleep own all" on sleep_logs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "sleep coach reads" on sleep_logs
  for select using (public.is_active_coach(auth.uid(), user_id));
create policy "water own all" on water_logs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "water coach reads" on water_logs
  for select using (public.is_active_coach(auth.uid(), user_id));

-- Coaching tables: both sides may read their own link; writes are role-checked.
create policy "coach_clients read own link" on coach_clients
  for select using (coach_id = auth.uid() or client_id = auth.uid());
create policy "coach_clients coach writes" on coach_clients
  for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
create policy "reviews coach writes" on session_reviews
  for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
create policy "reviews client reads" on session_reviews
  for select using (client_id = auth.uid());
create policy "check_ins read own link" on check_ins
  for select using (client_id = auth.uid() or coach_id = auth.uid());
create policy "check_ins client answers" on check_ins
  for update using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy "check_ins coach creates" on check_ins
  for insert with check (coach_id = auth.uid());
create policy "messages read own link" on coach_messages
  for select using (exists (
    select 1 from coach_clients cc
    where cc.id = coach_messages.coach_client_id
      and (cc.coach_id = auth.uid() or cc.client_id = auth.uid())
  ));
create policy "messages send own link" on coach_messages
  for insert with check (
    sender_id = auth.uid() and exists (
      select 1 from coach_clients cc
      where cc.id = coach_messages.coach_client_id
        and (cc.coach_id = auth.uid() or cc.client_id = auth.uid())
    ));

-- Seed data is separate, in replica/seed.sql, with Manuel's own
-- exercises and foods from his v3.1 plan. No Tracked data.
