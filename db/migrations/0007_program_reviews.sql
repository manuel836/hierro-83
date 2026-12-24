-- Hierro 83 — 0007: rutinas personalizadas: gimnasio y revisiones.

-- Lo que no hay en el gimnasio de la persona, para no volver a proponerlo:
-- {"unavailable": [slugs], "missingStations": [equipo]}.
alter table public.profiles
  add column gym_profile jsonb not null default '{}'
    check (jsonb_typeof(gym_profile) = 'object');
grant update (gym_profile) on public.profiles to authenticated;

-- Respuestas, sugerencias y lo que la persona aceptó. Puede incluir
-- molestias, así que solo la ve su dueño: el coach no tiene acceso.
create table public.program_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete cascade,
  week int not null check (week between 1 and 52),
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  suggestions jsonb not null check (jsonb_typeof(suggestions) = 'array'),
  accepted text[] not null default '{}',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (program_id, week)
);
create index on public.program_reviews (user_id);

alter table public.program_reviews enable row level security;
grant select, insert, delete on public.program_reviews to authenticated;
grant update (answers, suggestions, accepted, decided_at)
  on public.program_reviews to authenticated;
create policy "program_reviews own all" on public.program_reviews
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.programs p
      where p.id = program_reviews.program_id and p.user_id = auth.uid()
    )
  );

-- Aplica lo aceptado de una vez: marca la revisión, cambia los días que
-- faltan y guarda los máximos. Con los permisos de quien llama (RLS).
-- Devuelve false si ya estaba decidida: repetir no aplica dos veces.
create function public.apply_program_review(
  p_review uuid,
  p_accepted text[],
  p_days jsonb,
  p_config jsonb
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  v_program uuid;
begin
  update public.program_reviews
    set accepted = p_accepted, decided_at = now()
    where id = p_review and decided_at is null
    returning program_id into v_program;
  if v_program is null then
    return false;
  end if;
  -- Un día con entreno empezado o terminado no se toca.
  update public.program_days d
    set prescription = x.prescription
    from jsonb_to_recordset(p_days) as x(id uuid, prescription jsonb)
    where d.id = x.id
      and d.program_id = v_program
      and not exists (
        select 1 from public.workout_sessions s
        where s.program_day_id = d.id and s.status <> 'abandoned'
      );
  update public.programs
    set config = p_config, updated_at = now()
    where id = v_program;
  return true;
end;
$$;
revoke all on function public.apply_program_review(uuid, text[], jsonb, jsonb) from public;
grant execute on function public.apply_program_review(uuid, text[], jsonb, jsonb) to authenticated;
