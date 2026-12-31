-- Hierro 83 — 0018: conectar a un coach con un código y contestarle cada semana.

-- 1. El código del coach. Solo lo ve su dueño; quien entrena lo escribe para conectarse.
create table public.coach_codes (
  coach_id uuid primary key references public.profiles(id) on delete cascade,
  code text not null unique,
  updated_at timestamptz not null default now()
);
alter table public.coach_codes enable row level security;
revoke all on public.coach_codes from anonymous, authenticated;
grant select, delete on public.coach_codes to authenticated;
create policy "coach_codes own read" on public.coach_codes
  for select to authenticated using (coach_id = (select auth.uid()));
create policy "coach_codes own delete" on public.coach_codes
  for delete to authenticated using (coach_id = (select auth.uid()));

/** El código de quien llama; con p_new, uno nuevo. Al azar y aquí: elegirlo dejaría usar el que otro coach retiró. */
create function public.coach_code(p_new boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_letters constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_bytes bytea;
  v_code text;
begin
  if v_uid is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('coach_code:' || v_uid::text, 0));
  if not p_new then
    select code into v_code from public.coach_codes where coach_id = v_uid;
    if v_code is not null then return v_code; end if;
  end if;
  loop
    -- Los bytes del uuid que son azar completo; 32 letras caben justas en cada uno.
    v_bytes := uuid_send(gen_random_uuid());
    select string_agg(substr(v_letters, 1 + get_byte(v_bytes, i) % 32, 1), '') into v_code
      from unnest(array[0, 1, 2, 3, 4, 5, 9, 10]) i;
    exit when not exists (select 1 from public.coach_codes where code = v_code);
  end loop;
  insert into public.coach_codes (coach_id, code) values (v_uid, v_code)
    on conflict (coach_id) do update set code = excluded.code, updated_at = now();
  return v_code;
end;
$$;

-- 2. Conectarse. Solo con el código vigente: antes bastaba el id del coach, y quien entrena podía
-- reactivar sola una conexión que su coach terminó.
drop policy "coach_clients client grants" on public.coach_clients;
drop policy "coach_clients either closes" on public.coach_clients;
create policy "coach_clients either closes" on public.coach_clients
  for update to authenticated
  using (client_id = (select auth.uid()) or coach_id = (select auth.uid()))
  with check (
    (client_id = (select auth.uid()) or coach_id = (select auth.uid())) and status <> 'active'
  );

/** De quién es un código; null si no existe. Para enseñar el nombre antes de aceptar. */
create function public.coach_name_of(p_code text)
returns text
language sql
security definer
stable
set search_path = ''
as $$
  select p.name from public.coach_codes c join public.profiles p on p.id = c.coach_id
  where c.code = p_code and auth.uid() is not null;
$$;

/** Conecta a quien llama con el dueño del código. Un coach a la vez. */
create function public.join_coach(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_coach uuid;
  v_link uuid;
begin
  if v_uid is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  -- Dos toques a la vez no dejan dos conexiones.
  perform pg_advisory_xact_lock(hashtextextended('join_coach:' || v_uid::text, 0));
  select coach_id into v_coach from public.coach_codes where code = p_code;
  if v_coach is null then raise exception 'code_not_found' using errcode = 'PT404'; end if;
  if v_coach = v_uid then raise exception 'own_code' using errcode = 'PT400'; end if;
  select id into v_link from public.coach_clients
    where client_id = v_uid and coach_id = v_coach and status = 'active';
  if v_link is not null then return v_link; end if;
  if exists (select 1 from public.coach_clients where client_id = v_uid and status = 'active') then
    raise exception 'has_coach' using errcode = 'PT409';
  end if;
  -- Volver con el mismo coach conserva sus mensajes, pero el día se elige de nuevo.
  select id into v_link from public.coach_clients
    where client_id = v_uid and coach_id = v_coach order by updated_at desc limit 1;
  if v_link is not null then
    update public.coach_clients
      set status = 'active', checkin_schedule = '{}', created_at = now(), updated_at = now()
      where id = v_link;
    return v_link;
  end if;
  insert into public.coach_clients (coach_id, client_id) values (v_coach, v_uid) returning id into v_link;
  return v_link;
end;
$$;

/** El coach de quien llama: su perfil no se puede leer, solo el nombre. */
create function public.my_coach()
returns table (link_id uuid, coach_id uuid, name text, schedule jsonb, since timestamptz)
language sql
security definer
stable
set search_path = ''
as $$
  select cc.id, cc.coach_id, p.name, cc.checkin_schedule, cc.created_at
  from public.coach_clients cc join public.profiles p on p.id = cc.coach_id
  where cc.client_id = auth.uid() and cc.status = 'active'
  order by cc.created_at desc limit 1;
$$;

/** El día de la semana en que pide el check-in (0 = lunes); null lo quita. */
create function public.set_checkin_day(p_client uuid, p_day int, p_since date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_day is not null and (p_day not between 0 and 6 or p_since is null) then
    raise exception 'invalid_input' using errcode = 'PT400';
  end if;
  update public.coach_clients
    set checkin_schedule = case when p_day is null then '{}'::jsonb
        else jsonb_build_object('day', p_day, 'since', p_since) end,
      updated_at = now()
    where coach_id = auth.uid() and client_id = p_client and status = 'active';
  if not found then raise exception 'forbidden' using errcode = 'PT403'; end if;
end;
$$;

/**
 * La comida de su atleta, solo en cuentas: días anotados y promedio de los días ya cerrados. Quien come por
 * porciones no ve calorías en la app; su coach tampoco.
 */
create function public.athlete_food(p_client uuid, p_from date, p_to date)
returns table (days int, kcal int, protein_g int)
language sql
security definer
stable
set search_path = ''
as $$
  with logged as (
    select f.log_date, sum(f.kcal) as kcal, sum(f.protein_g) as protein_g
    from public.food_logs f
    where f.user_id = p_client and f.deleted_at is null and f.log_date between p_from and p_to
      and public.is_active_coach(auth.uid(), p_client)
    group by f.log_date
  ), counts as (
    select not exists (
      select 1 from public.nutrition_plans p
      where p.user_id = p_client and p.status = 'active' and p.answers ->> 'tracking' = 'portions'
    ) as shown
  )
  select count(*)::int,
    case when (select shown from counts) then round(avg(l.kcal) filter (where l.log_date < p_to))::int end,
    case when (select shown from counts) then round(avg(l.protein_g) filter (where l.log_date < p_to))::int end
  from logged l;
$$;

revoke execute on function public.coach_code(boolean) from public;
revoke execute on function public.athlete_food(uuid, date, date) from public;
revoke execute on function public.coach_name_of(text) from public;
revoke execute on function public.join_coach(text) from public;
revoke execute on function public.my_coach() from public;
revoke execute on function public.set_checkin_day(uuid, int, date) from public;
grant execute on function public.coach_code(boolean) to authenticated;
grant execute on function public.athlete_food(uuid, date, date) to authenticated;
grant execute on function public.coach_name_of(text) to authenticated;
grant execute on function public.join_coach(text) to authenticated;
grant execute on function public.my_coach() to authenticated;
grant execute on function public.set_checkin_day(uuid, int, date) to authenticated;

-- 3. El check-in lo crea quien entrena al contestar; el coach solo elige el día.
drop policy "check_ins coach creates" on public.check_ins;
create policy "check_ins client creates" on public.check_ins
  for insert to authenticated with check (
    client_id = (select auth.uid()) and exists (
      select 1 from public.coach_clients cc
      where cc.id = check_ins.coach_client_id
        and cc.client_id = (select auth.uid())
        and cc.coach_id = check_ins.coach_id
        and cc.status = 'active'
    )
  );
create unique index check_ins_one_per_day on public.check_ins (coach_client_id, due_date);
alter table public.check_ins add constraint check_ins_answers_size
  check (octet_length(answers::text) <= 4000);

-- Al terminar, quien fue su coach deja de leer lo que le contestó.
drop policy "check_ins read own link" on public.check_ins;
create policy "check_ins read own link" on public.check_ins
  for select to authenticated using (
    client_id = (select auth.uid())
    or (coach_id = (select auth.uid()) and public.is_active_coach((select auth.uid()), client_id))
  );

-- 4. Lo que no se acepta al conectar, no se puede leer: medidas, fotos, agua, la comida una por una (va en
-- cuentas, con athlete_food) ni lo borrado. Y el coach no cambia calorías ni crea programas: la app cuida las
-- primeras con lo que sabe de la persona, y un programa sin días taparía el suyo.
drop policy "measurements coach reads" on public.body_measurements;
drop policy "photos coach reads" on public.progress_photos;
drop policy "water coach reads" on public.water_logs;
drop policy "food_logs coach reads" on public.food_logs;
drop policy "targets coach reads" on public.nutrition_targets;
drop policy "targets coach writes" on public.nutrition_targets;
drop policy "programs coach writes own" on public.programs;
drop policy "sessions coach reads" on public.workout_sessions;
create policy "sessions coach reads" on public.workout_sessions
  for select to authenticated
  using (deleted_at is null and public.is_active_coach((select auth.uid()), user_id));
drop policy "sets coach reads" on public.sets;
create policy "sets coach reads" on public.sets
  for select to authenticated
  using (deleted_at is null and public.is_active_coach((select auth.uid()), user_id));
