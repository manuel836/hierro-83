-- Hierro 83 — 0010: ayuda con IA (permiso y uso diario).

-- Ni el texto ni las fotos se guardan: solo quién aceptó y cuántas veces la usó.

-- 1. Permiso. Sin fila, nada de lo que escribe sale de la app.
create table public.ai_access (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  allowed_at timestamptz not null default now()
);
alter table public.ai_access enable row level security;
-- Las tablas nuevas nacen con todos los permisos para authenticated.
revoke all on public.ai_access from anonymous, authenticated;
grant select, insert, delete on public.ai_access to authenticated;
create policy "ai_access own all" on public.ai_access
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 2. Uso por día. El cupo gratuito es de toda la app: que una cuenta no lo gaste.
create table public.ai_use (
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Día en UTC, que es cuando se renueva el cupo.
  day date not null,
  task text not null check (task in ('food', 'ticket', 'case', 'ask')),
  uses integer not null check (uses > 0),
  primary key (user_id, day, task)
);
alter table public.ai_use enable row level security;
-- Cada quien ve su uso; solo la función de abajo lo cambia.
revoke all on public.ai_use from anonymous, authenticated;
grant select on public.ai_use to authenticated;
create policy "ai_use own read" on public.ai_use
  for select to authenticated
  using (user_id = (select auth.uid()));

-- 3. Aparta un uso y dice cuántos quedan hoy.
create function public.take_ai_use(p_task text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Los claims se leen del ajuste, no con auth.uid(): ver 0004.
  v_claims jsonb := nullif(
    pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb;
  v_user uuid;
  v_limit integer := case p_task
    when 'food' then 30
    when 'ticket' then 8
    when 'case' then 6
    when 'ask' then 25
  end;
  v_uses integer;
begin
  if v_claims is null then
    v_claims := auth.jwt();
  end if;
  v_user := (v_claims ->> 'sub')::uuid;
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if v_limit is null then
    raise exception 'invalid_task' using errcode = 'PT400';
  end if;
  if not exists (select 1 from public.ai_access where user_id = v_user) then
    raise exception 'ai_not_allowed' using errcode = 'PT403';
  end if;
  -- Suma y tope en una sola orden: dos toques a la vez no se pasan.
  insert into public.ai_use as u (user_id, day, task, uses)
  values (v_user, (pg_catalog.now() at time zone 'utc')::date, p_task, 1)
  on conflict (user_id, day, task) do update
    set uses = u.uses + 1
    where u.uses < v_limit
  returning u.uses into v_uses;
  if v_uses is null then
    raise exception 'ai_limit' using errcode = 'PT429';
  end if;
  return v_limit - v_uses;
end;
$$;
revoke execute on function public.take_ai_use(text) from public, anonymous;
grant execute on function public.take_ai_use(text) to authenticated;
