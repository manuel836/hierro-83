-- Hierro 83 — 0019: el coach manda una rutina y quien entrena decide si la empieza.

/**
 * ¿Tiene la forma de una rutina? Va en la base porque un coach puede escribir sin pasar por la app, y quien
 * la recibe la ve y la entrena: algo mal formado le trabaría las pantallas. Cada semana trae todos sus días.
 */
create function public.routine_ok(p_weeks int, p_weekdays int[], p_days jsonb, p_customs jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d jsonb;
  e jsonb;
  v_slugs text[] := '{}';
  v_seen text[] := '{}';
  v_key text;
  v_limits jsonb := jsonb_build_object('weeks', p_weeks, 'n', cardinality(p_weekdays));
begin
  if p_weekdays is distinct from array(select distinct w from unnest(p_weekdays) w where w between 0 and 6 order by w)
    or jsonb_typeof(p_days) <> 'array' or jsonb_typeof(p_customs) <> 'array'
    or jsonb_array_length(p_days) <> p_weeks * cardinality(p_weekdays)
    or jsonb_array_length(p_customs) > 60
  then return false; end if;

  for d in select * from jsonb_array_elements(p_days) loop
    if jsonb_typeof(d) <> 'object' or jsonb_typeof(d -> 'prescription') is distinct from 'array'
      or not jsonb_path_exists(d, '$ ? (@.week >= 1 && @.week <= $weeks && @.week.floor() == @.week
        && @.day >= 1 && @.day <= $n && @.day.floor() == @.day
        && @.title.type() == "string" && @.title like_regex "^.{0,120}$" flag "s")', v_limits)
      or jsonb_array_length(d -> 'prescription') not between 1 and 15
    then return false; end if;
    v_key := (d ->> 'week') || '/' || (d ->> 'day');
    if v_key = any (v_seen) then return false; end if;
    v_seen := v_seen || v_key;

    for e in select * from jsonb_array_elements(d -> 'prescription') loop
      if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'sets') is distinct from 'array'
        or not jsonb_path_exists(e, '$ ? (@.slug like_regex "^[A-Za-z0-9:_-]{1,120}$"
          && @.name like_regex "^.{1,120}$" flag "s" && @.restS >= 0 && @.restS <= 900
          && (!exists(@.notes) || @.notes.type() == "string"))')
        or char_length(coalesce(e ->> 'notes', '')) > 500
        or jsonb_array_length(e -> 'sets') not between 1 and 12
        or exists (
          select 1 from jsonb_array_elements(e -> 'sets') s
          where jsonb_typeof(s) <> 'object' or not jsonb_path_exists(s, '$ ? (@.reps >= 1 && @.reps <= 50 && @.reps.floor() == @.reps
            && (!exists(@.repsMax) || @.repsMax == null || (@.repsMax >= 1 && @.repsMax <= 60 && @.repsMax.floor() == @.repsMax))
            && (!exists(@.weightKg) || @.weightKg == null || (@.weightKg >= 0 && @.weightKg <= 600))
            && (!exists(@.rir) || @.rir == null || (@.rir >= 0 && @.rir <= 10 && @.rir.floor() == @.rir))
            && !exists(@.pct) && !exists(@.amrap)
            && (!exists(@.deload) || @.deload == true || @.deload == false))')
        )
      then return false; end if;
      v_slugs := v_slugs || (e ->> 'slug');
    end loop;
  end loop;

  -- Cada ejercicio que se copiaría en su cuenta sale en la rutina: así lo ve antes de aceptar.
  return not exists (
    select 1 from jsonb_array_elements(p_customs) c
    where jsonb_typeof(c) <> 'object'
      or not jsonb_path_exists(c, '$ ? (@.id like_regex "^[0-9a-f-]{36}$" && @.name like_regex "^.{1,120}$" flag "s")')
      or not ('propio:' || (c ->> 'id')) = any (v_slugs)
      or exists (
        select 1 from unnest(array['muscleGroups', 'equipment', 'primaryMuscles', 'secondaryMuscles', 'instructions']) k
        where c ? k and jsonb_typeof(c -> k) <> 'array'
      )
      or exists (
        select 1 from unnest(array['unilateral', 'bodyweight']) k where c ? k and jsonb_typeof(c -> k) <> 'boolean'
      )
  );
end;
$$;
revoke execute on function public.routine_ok(int, int[], jsonb, jsonb) from public;
grant execute on function public.routine_ok(int, int[], jsonb, jsonb) to authenticated;

-- 1. Lo que el coach manda. `days` trae todas las semanas ya escritas; `customs`, los ejercicios que creó el
-- coach, para que quien entrena reciba su copia; `copies`, qué copia le tocó a cada uno.
create table public.coach_routines (
  -- Lo genera la pantalla: repetir la petición no manda otra.
  id uuid primary key,
  coach_client_id uuid not null references public.coach_clients(id) on delete cascade,
  coach_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  note text not null default '' check (char_length(note) <= 500),
  weeks int not null check (weeks between 1 and 16),
  -- 0 = lunes, de menor a mayor; el día n es el n-ésimo.
  weekdays int[] not null check (cardinality(weekdays) between 1 and 7),
  days jsonb not null check (jsonb_typeof(days) = 'array' and octet_length(days::text) <= 1500000),
  customs jsonb not null default '[]' check (jsonb_typeof(customs) = 'array' and octet_length(customs::text) <= 60000),
  copies jsonb not null default '{}' check (jsonb_typeof(copies) = 'object'),
  -- Un cambio a la rutina que ya lleva: solo toca lo que falta desde esa semana.
  program_id uuid references public.programs(id) on delete set null,
  from_week int check (from_week between 1 and 16),
  status text not null default 'sent' check (status in ('sent', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (from_week is null or from_week <= weeks),
  constraint coach_routines_shape check (public.routine_ok(weeks, weekdays, days, customs))
);
create unique index coach_routines_one_sent on public.coach_routines (coach_client_id) where status = 'sent';
create index on public.coach_routines (client_id, status);
create index on public.coach_routines (coach_id, client_id);
create index on public.coach_routines (program_id);
alter table public.coach_routines enable row level security;
revoke all on public.coach_routines from anonymous, authenticated;
grant select on public.coach_routines to authenticated;
grant insert (id, coach_client_id, coach_id, client_id, name, note, weeks, weekdays, days, customs, program_id, from_week)
  on public.coach_routines to authenticated;
grant update (status, decided_at) on public.coach_routines to authenticated;

create policy "coach_routines read own link" on public.coach_routines
  for select to authenticated using (
    client_id = (select auth.uid())
    or (coach_id = (select auth.uid()) and public.is_active_coach((select auth.uid()), client_id))
  );
create policy "coach_routines coach sends" on public.coach_routines
  for insert to authenticated with check (
    coach_id = (select auth.uid()) and status = 'sent' and exists (
      select 1 from public.coach_clients cc
      where cc.id = coach_routines.coach_client_id
        and cc.coach_id = (select auth.uid())
        and cc.client_id = coach_routines.client_id
        and cc.status = 'active'
    )
    -- Un cambio solo va sobre un programa que este coach mandó a esta persona.
    and (program_id is null or exists (
      select 1 from public.programs p
      where p.id = coach_routines.program_id
        and p.user_id = coach_routines.client_id and p.coach_id = (select auth.uid())
    ))
  );
-- Aceptar solo lo hace accept_routine: el coach retira y quien entrena rechaza.
create policy "coach_routines either closes" on public.coach_routines
  for update to authenticated
  using (status = 'sent' and (client_id = (select auth.uid()) or coach_id = (select auth.uid())))
  with check (
    (client_id = (select auth.uid()) and status = 'declined')
    or (coach_id = (select auth.uid()) and status = 'withdrawn')
  );

/** Retira la que no han contestado y manda la nueva, juntas: si la nueva no entra, la de antes sigue. */
create function public.send_routine(
  p_id uuid, p_link uuid, p_client uuid, p_name text, p_note text, p_weeks int, p_weekdays int[],
  p_days jsonb, p_customs jsonb, p_program uuid, p_from_week int
) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.coach_routines set status = 'withdrawn', decided_at = now()
    where coach_client_id = p_link and status = 'sent' and id <> p_id;
  insert into public.coach_routines
    (id, coach_client_id, coach_id, client_id, name, note, weeks, weekdays, days, customs, program_id, from_week)
    values (p_id, p_link, auth.uid(), p_client, p_name, p_note, p_weeks, p_weekdays, p_days, p_customs, p_program, p_from_week);
end;
$$;
revoke execute on function public.send_routine(uuid, uuid, uuid, text, text, int, int[], jsonb, jsonb, uuid, int) from public;
grant execute on function public.send_routine(uuid, uuid, uuid, text, text, int, int[], jsonb, jsonb, uuid, int) to authenticated;

-- 2. El coach ve cómo va lo que él mandó, y nada más de los programas. Escribir, solo su dueño.
create policy "programs coach reads own" on public.programs
  for select to authenticated
  using (coach_id = (select auth.uid()) and public.is_active_coach((select auth.uid()), user_id));
drop policy "program_days own via program" on public.program_days;
create policy "program_days own via program" on public.program_days
  for all to authenticated
  using (exists (select 1 from public.programs p where p.id = program_days.program_id and p.user_id = (select auth.uid())))
  with check (exists (select 1 from public.programs p where p.id = program_days.program_id and p.user_id = (select auth.uid())));
create policy "program_days coach reads own" on public.program_days
  for select to authenticated
  using (exists (
    select 1 from public.programs p
    where p.id = program_days.program_id and p.coach_id = (select auth.uid())
      and public.is_active_coach((select auth.uid()), p.user_id)
  ));

/**
 * Quien entrena acepta: se copian los ejercicios propios del coach y se crea el programa (el que tenía se
 * archiva) o, si es un cambio, se reescribe lo que falta desde esa semana. Lo empezado o hecho no se toca.
 * `p_order`: en qué lugar de su semana cae cada día, contando desde hoy. Todo o nada; repetirlo no hace dos.
 */
create function public.accept_routine(p_id uuid, p_started_on date, p_order int[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r public.coach_routines;
  v_program uuid;
  v_order int[];
  v_custom jsonb;
  v_copy uuid;
  v_copies jsonb := '{}';
  v_days jsonb;
begin
  if v_uid is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select * into r from public.coach_routines where id = p_id and client_id = v_uid for update;
  if not found then raise exception 'routine_not_found' using errcode = 'PT404'; end if;
  if r.status = 'accepted' then return r.program_id; end if;
  if r.status <> 'sent' or not exists (
    select 1 from public.coach_clients where id = r.coach_client_id and status = 'active'
  ) then raise exception 'routine_closed' using errcode = 'PT409'; end if;

  -- El orden tiene que ser una permutación de 1..n.
  if r.program_id is null and (
    cardinality(p_order) is distinct from cardinality(r.weekdays)
    or exists (select 1 from generate_series(1, cardinality(r.weekdays)) n where n <> all (p_order))
  ) then raise exception 'invalid_input' using errcode = 'PT400'; end if;

  for v_custom in select * from jsonb_array_elements(r.customs) loop
    -- Si ya tiene la copia (de una rutina anterior), se usa la misma: su historial sigue.
    select e.id into v_copy from public.exercises e
      where e.user_id = v_uid and e.id in (
        select (c.copies ->> (v_custom ->> 'id'))::uuid from public.coach_routines c
        where c.client_id = v_uid and c.coach_id = r.coach_id and c.copies ? (v_custom ->> 'id')
      ) limit 1;
    if v_copy is null then
      insert into public.exercises (user_id, name, muscle_groups, equipment, unilateral, is_bodyweight,
          primary_muscles, secondary_muscles, instructions)
        values (v_uid, left(v_custom ->> 'name', 120),
          array(select jsonb_array_elements_text(coalesce(v_custom -> 'muscleGroups', '[]'))),
          array(select jsonb_array_elements_text(coalesce(v_custom -> 'equipment', '[]'))),
          coalesce((v_custom ->> 'unilateral')::boolean, false),
          coalesce((v_custom ->> 'bodyweight')::boolean, false),
          array(select jsonb_array_elements_text(coalesce(v_custom -> 'primaryMuscles', '[]'))),
          array(select jsonb_array_elements_text(coalesce(v_custom -> 'secondaryMuscles', '[]'))),
          array(select jsonb_array_elements_text(coalesce(v_custom -> 'instructions', '[]'))))
        returning id into v_copy;
    end if;
    v_copies := v_copies || jsonb_build_object(v_custom ->> 'id', v_copy);
  end loop;

  -- Un propio que no viene en `customs` solo puede ser de quien entrena: lo puso ella en lugar de otro.
  if exists (
    select 1 from jsonb_array_elements(r.days) d, jsonb_array_elements(d -> 'prescription') e
    where e ->> 'slug' like 'propio:%' and not v_copies ? substr(e ->> 'slug', 8)
      and not exists (select 1 from public.exercises x where x.user_id = v_uid and x.id::text = substr(e ->> 'slug', 8))
  ) then raise exception 'routine_closed' using errcode = 'PT409'; end if;

  -- `propio:<id del coach>` pasa a ser `propio:<id de su copia>`.
  select jsonb_agg(jsonb_build_object('week', d -> 'week', 'day', d -> 'day', 'title', d -> 'title',
      'prescription', (
        select coalesce(jsonb_agg(
          case when e ->> 'slug' like 'propio:%' and v_copies ? substr(e ->> 'slug', 8)
            then e || jsonb_build_object('slug', 'propio:' || (v_copies ->> substr(e ->> 'slug', 8)))
            else e end order by n), '[]')
        from jsonb_array_elements(d -> 'prescription') with ordinality as x(e, n)
      )))
    into v_days from jsonb_array_elements(r.days) d;

  if r.program_id is null then
    v_program := gen_random_uuid();
    v_order := p_order;
    update public.programs set status = 'archived', updated_at = now()
      where user_id = v_uid and status = 'active' and slug is not null;
    insert into public.programs (id, user_id, coach_id, name, slug, weeks, status, started_on, config)
      values (v_program, v_uid, r.coach_id, r.name, 'coach', r.weeks, 'active', p_started_on,
        jsonb_build_object('trainingMax', '{}'::jsonb, 'roundTo', 2.5, 'cycle', 1, 'weekdays', (
          select jsonb_agg(r.weekdays[i] order by v_order[i]) from generate_series(1, cardinality(r.weekdays)) i)));
  else
    v_program := r.program_id;
    perform 1 from public.programs
      where id = v_program and user_id = v_uid and coach_id = r.coach_id and status = 'active' for update;
    if not found then raise exception 'routine_closed' using errcode = 'PT409'; end if;
    -- El programa ya tiene su orden: se respeta.
    select array(
      select (select o.n::int from jsonb_array_elements_text(p.config -> 'weekdays') with ordinality as o(w, n) where o.w::int = r.weekdays[i])
      from generate_series(1, cardinality(r.weekdays)) i order by i)
      into v_order from public.programs p where p.id = v_program;
    if array_position(v_order, null) is not null then raise exception 'routine_closed' using errcode = 'PT409'; end if;
    -- Los días que siguen se corrigen en su sitio: el teléfono puede empezar uno sin señal con el que ya tenía.
    update public.program_days d set title = x.title, prescription = x.prescription
      from jsonb_to_recordset(v_days) as x(week int, day int, title text, prescription jsonb)
      where d.program_id = v_program and d.week = x.week and d.day = v_order[x.day]
        and x.week >= coalesce(r.from_week, 1) and x.week <= r.weeks
        and not exists (select 1 from public.workout_sessions s where s.program_day_id = d.id and s.status <> 'abandoned');
    delete from public.program_days d
      where d.program_id = v_program and d.week > r.weeks
        and not exists (select 1 from public.workout_sessions s where s.program_day_id = d.id and s.status <> 'abandoned');
    update public.programs set name = r.name, weeks = r.weeks, updated_at = now() where id = v_program;
  end if;

  insert into public.program_days (program_id, week, day, title, prescription)
    select v_program, x.week, v_order[x.day], x.title, x.prescription
    from jsonb_to_recordset(v_days) as x(week int, day int, title text, prescription jsonb)
    where x.week >= coalesce(r.from_week, 1) and x.week <= r.weeks and x.day between 1 and cardinality(r.weekdays)
      and not exists (
        select 1 from public.program_days d
        where d.program_id = v_program and d.week = x.week and d.day = v_order[x.day]
      );
  update public.coach_routines
    set status = 'accepted', decided_at = now(), program_id = v_program, copies = v_copies
    where id = r.id;
  return v_program;
end;
$$;
revoke execute on function public.accept_routine(uuid, date, int[]) from public;
grant execute on function public.accept_routine(uuid, date, int[]) to authenticated;
