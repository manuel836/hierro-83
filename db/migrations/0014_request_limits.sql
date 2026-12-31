-- Hierro 83 — 0014: tope diario por cuenta en lo que cuesta dinero, cupo o tiempo.

-- Se cuenta aquí porque la app se atiende desde varias instancias a la vez.
create table public.request_use (
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Día en UTC, como el tope de la IA.
  day date not null,
  kind text not null check (kind in ('export', 'import', 'backup', 'restore', 'barcode', 'upload')),
  uses integer not null check (uses > 0),
  primary key (user_id, day, kind)
);
alter table public.request_use enable row level security;
-- Las tablas nuevas nacen con todos los permisos para authenticated: aquí no
-- queda ninguno, ni de lectura. Solo la función de abajo la toca.
revoke all on public.request_use from anonymous, authenticated;

-- Aparta una petición y dice cuántas quedan hoy.
create function public.take_request(p_kind text)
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
  -- Los mismos números que lib/limits/kinds.ts; tests/limits.test.ts los compara.
  v_limit integer := case p_kind
    when 'export' then 20
    when 'import' then 20
    when 'backup' then 6
    when 'restore' then 60
    when 'barcode' then 150
    when 'upload' then 60
  end;
  v_today date := (pg_catalog.now() at time zone 'utc')::date;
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
    raise exception 'invalid_kind' using errcode = 'PT400';
  end if;
  delete from public.request_use where user_id = v_user and day < v_today - 7;
  -- Suma y tope en una sola orden: dos toques a la vez no se pasan.
  insert into public.request_use as u (user_id, day, kind, uses)
  values (v_user, v_today, p_kind, 1)
  on conflict (user_id, day, kind) do update
    set uses = u.uses + 1
    where u.uses < v_limit
  returning u.uses into v_uses;
  if v_uses is null then
    raise exception 'too_many' using errcode = 'PT429';
  end if;
  return v_limit - v_uses;
end;
$$;
revoke execute on function public.take_request(text) from public, anonymous;
grant execute on function public.take_request(text) to authenticated;
