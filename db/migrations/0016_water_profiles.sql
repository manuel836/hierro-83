-- Hierro 83 — 0016: lo que contesta la persona para calcular su meta de agua.

-- Una fila por persona. Si su médico cuida sus líquidos se guarda la cantidad o que no lleva meta, nunca
-- por qué. La ve su dueño, nunca el coach.
create table public.water_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.water_profiles enable row level security;
-- Las tablas nuevas nacen con todos los permisos para authenticated.
revoke all on public.water_profiles from anonymous, authenticated;
grant select, insert, delete on public.water_profiles to authenticated;
-- El upsert del Data API reescribe también user_id; RLS impide cambiar de dueño.
grant update (user_id, answers, updated_at) on public.water_profiles to authenticated;
create policy "water_profiles own all" on public.water_profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
