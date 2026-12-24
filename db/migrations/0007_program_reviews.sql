-- Hierro 83 — 0007: rutinas personalizadas: gimnasio, molestias y revisiones.

-- Lo que no hay en el gimnasio de la persona, para no volver a proponerlo:
-- {"unavailable": [slugs], "missingStations": [equipo]}.
alter table public.profiles
  add column gym_profile jsonb not null default '{}'
    check (jsonb_typeof(gym_profile) = 'object');
grant update (gym_profile) on public.profiles to authenticated;

-- Las dos tablas pueden incluir molestias: solo las ve su dueño, nunca el
-- coach. Por eso no van en workout_sessions, que el coach sí puede leer.

-- 1. Cómo se sintió cada entreno.
create table public.session_feedback (
  session_id uuid primary key
    references public.workout_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  feedback jsonb not null check (jsonb_typeof(feedback) = 'object'),
  updated_at timestamptz not null default now()
);
create index on public.session_feedback (user_id);
alter table public.session_feedback enable row level security;
grant select, insert, delete on public.session_feedback to authenticated;
grant update (session_id, user_id, feedback, updated_at)
  on public.session_feedback to authenticated;
create policy "session_feedback own all" on public.session_feedback
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.workout_sessions s
      where s.id = session_feedback.session_id and s.user_id = auth.uid()
    )
  );

-- 2. Revisión semanal: respuestas, sugerencias y lo que se aceptó.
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

-- Las funciones siguientes corren con los permisos de quien llama (RLS) y
-- en una sola transacción: o se aplica todo, o nada.

-- 3. Crea un programa con sus días y archiva el que estaba activo.
-- Repetir con el mismo id no crea otro.
create function public.create_program(
  p_id uuid,
  p_user uuid,
  p_name text,
  p_slug text,
  p_weeks int,
  p_started_on date,
  p_config jsonb,
  p_days jsonb,
  p_gym jsonb,
  p_replace uuid,
  p_replace_status text
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.programs where id = p_id;
  if found then
    return p_id;
  end if;
  if p_replace is not null then
    update public.programs
      set status = p_replace_status, updated_at = now()
      where id = p_replace and user_id = p_user and status = 'active';
  end if;
  insert into public.programs
    (id, user_id, coach_id, name, slug, weeks, status, started_on, config)
    values (p_id, p_user, null, p_name, p_slug, p_weeks, 'active', p_started_on, p_config);
  insert into public.program_days (program_id, week, day, title, prescription)
    select p_id, x.week, x.day, x.title, x.prescription
    from jsonb_to_recordset(p_days)
      as x(week int, day int, title text, prescription jsonb);
  update public.profiles set gym_profile = p_gym where id = p_user;
  return p_id;
end;
$$;

-- 4. Cambia la prescripción de días que faltan. Cada fila trae la que se
-- leyó (`was`): si otro cambio llegó antes, se rechaza en vez de pisarlo.
-- PT409 = HTTP 409 en PostgREST; con 40001 reintentaría sin fin.
-- Un día con entreno empezado o terminado no se toca.
create function public.update_program_days(p_program uuid, p_days jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if exists (
    select 1
    from jsonb_to_recordset(p_days) as x(id uuid, was jsonb, prescription jsonb)
    join public.program_days d on d.id = x.id and d.program_id = p_program
    where d.prescription is distinct from x.was
  ) then
    raise exception 'program_changed' using errcode = 'PT409';
  end if;
  update public.program_days d
    set prescription = x.prescription
    from jsonb_to_recordset(p_days) as x(id uuid, was jsonb, prescription jsonb)
    where d.id = x.id
      and d.program_id = p_program
      and not exists (
        select 1 from public.workout_sessions s
        where s.program_day_id = d.id and s.status <> 'abandoned'
      );
end;
$$;

-- 5. Aplica lo aceptado de una revisión. false = ya estaba decidida.
-- p_config solo trae las claves que cambian de `config`; p_planner, las de
-- `config.planner`.
create function public.apply_program_review(
  p_review uuid,
  p_accepted text[],
  p_days jsonb,
  p_config jsonb,
  p_planner jsonb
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
  perform 1 from public.programs where id = v_program for update;
  perform public.update_program_days(v_program, p_days);
  update public.programs
    set config = config || p_config || jsonb_build_object(
          'planner', coalesce(config -> 'planner', '{}'::jsonb) || p_planner),
        updated_at = now()
    where id = v_program;
  return true;
end;
$$;

-- 6. Cambia un ejercicio en lo que falta del programa y lo recuerda.
-- p_list: 'unavailable' (no lo hay en su gimnasio) o 'excluded'.
create function public.swap_program_exercise(
  p_program uuid,
  p_user uuid,
  p_days jsonb,
  p_slug text,
  p_list text
) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_list not in ('unavailable', 'excluded') then
    raise exception 'invalid_list';
  end if;
  perform 1 from public.programs where id = p_program for update;
  perform public.update_program_days(p_program, p_days);
  update public.programs
    set config = jsonb_set(
          config, array['planner', p_list],
          (coalesce(config #> array['planner', p_list], '[]'::jsonb) - p_slug)
            || to_jsonb(p_slug)),
        updated_at = now()
    where id = p_program and config ? 'planner';
  if p_list = 'unavailable' then
    update public.profiles
      set gym_profile = jsonb_set(
        gym_profile, '{unavailable}',
        (coalesce(gym_profile -> 'unavailable', '[]'::jsonb) - p_slug)
          || to_jsonb(p_slug))
      where id = p_user;
  end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_program(uuid, uuid, text, text, int, date, jsonb, jsonb, jsonb, uuid, text)',
    'public.update_program_days(uuid, jsonb)',
    'public.apply_program_review(uuid, text[], jsonb, jsonb, jsonb)',
    'public.swap_program_exercise(uuid, uuid, jsonb, text, text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
