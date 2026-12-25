-- Hierro 83 — 0011: medidas de los análisis por video.

-- Solo números: ni el video ni la estatura. Los ve su dueño, nunca el coach.

create table public.technique_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Lo genera la pantalla, uno por video: repetir el análisis reemplaza.
  client_id uuid not null,
  -- Sin llave foránea: la serie del entreno puede sincronizarse después.
  set_client_id uuid,
  lift text not null check (lift in ('squat', 'bench', 'deadlift')),
  kg numeric check (kg > 0 and kg <= 1000),
  done_on date not null,
  -- Con case: jsonb_array_length falla si no es arreglo y `and` no asegura el orden.
  reps jsonb not null check (
    case when jsonb_typeof(reps) = 'array'
      then jsonb_array_length(reps) between 1 and 60
      else false
    end),
  thigh numeric check (thigh between 0.3 and 1.5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_id)
);
create index on public.technique_sets (user_id, done_on desc);
alter table public.technique_sets enable row level security;
-- Las tablas nuevas nacen con todos los permisos para authenticated.
revoke all on public.technique_sets from anonymous, authenticated;
grant select, insert, delete on public.technique_sets to authenticated;
-- El upsert del Data API reescribe también user_id y client_id; RLS impide cambiar de dueño.
grant update (user_id, client_id, set_client_id, lift, kg, done_on, reps, thigh, updated_at)
  on public.technique_sets to authenticated;
create policy "technique_sets own all" on public.technique_sets
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
