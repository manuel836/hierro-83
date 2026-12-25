-- Hierro 83 — 0012: metas con fecha por levantamiento.

-- Una por levantamiento: cambiarla la reemplaza. La ve su dueño, nunca el coach.

create table public.lift_goals (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lift text not null check (lift in ('squat', 'bench', 'deadlift')),
  target_kg numeric not null check (target_kg > 0 and target_kg <= 1000),
  due_on date not null,
  -- Desde cuándo cuenta: cambiarla empieza de nuevo.
  set_on date not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, lift),
  check (due_on > set_on)
);
alter table public.lift_goals enable row level security;
-- Las tablas nuevas nacen con todos los permisos para authenticated.
revoke all on public.lift_goals from anonymous, authenticated;
grant select, insert, delete on public.lift_goals to authenticated;
-- El upsert del Data API reescribe también user_id y lift; RLS impide cambiar de dueño.
grant update (user_id, lift, target_kg, due_on, set_on, updated_at)
  on public.lift_goals to authenticated;
create policy "lift_goals own all" on public.lift_goals
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
