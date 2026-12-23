-- Hierro 83 — 0003_auth_storage.sql
-- Lo que faltaba para usar la app con una cuenta real: perfil al
-- entrar, permisos de tablas, escritura de PRs y Storage.
-- Correr UNA vez, después de 0001 y 0002.

-- 1. Permisos explícitos. Los proyectos nuevos de Supabase pueden no
-- darlos solos. Las filas siguen limitadas por RLS; sin sesión, nada.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- 2. PRs. recomputePrs escribe con el cliente del usuario (en v1 no
-- hay service role), y 0001 solo permitía leer.
create policy "prs own insert" on public.personal_records
  for insert to authenticated with check (user_id = auth.uid());
create policy "prs own update" on public.personal_records
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "prs own delete" on public.personal_records
  for delete to authenticated using (user_id = auth.uid());

-- 3. Perfil. /auth/callback la llama en cada acceso. Crea el perfil
-- si falta y entrega las filas semilla (plantillas, objetivos y peso)
-- a la PRIMERA cuenta que entra; después el perfil semilla se borra.
-- SECURITY DEFINER porque RLS impide tocar las filas semilla. No
-- recibe parámetros: solo actúa sobre auth.uid().
create or replace function public.ensure_profile()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_seed constant uuid := '00000000-0000-4000-8000-000000000001';
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  -- Dos accesos a la vez no deben repartirse la semilla.
  perform pg_catalog.pg_advisory_xact_lock(8300003);
  if exists (select 1 from public.profiles where id = v_uid) then
    return;
  end if;

  select u.email into v_email from auth.users u where u.id = v_uid;
  if v_email is null then
    raise exception 'email_required' using errcode = '22023';
  end if;
  insert into public.profiles (id, name, email)
  values (
    v_uid,
    coalesce(nullif(pg_catalog.split_part(v_email, '@', 1), ''), 'Atleta'),
    v_email
  );

  if exists (select 1 from public.profiles where id = v_seed) then
    update public.workout_templates set user_id = v_uid where user_id = v_seed;
    update public.nutrition_targets set user_id = v_uid where user_id = v_seed;
    update public.body_weight_logs set user_id = v_uid where user_id = v_seed;
    delete from public.profiles where id = v_seed;
  end if;
end;
$$;
revoke all on function public.ensure_profile() from public, anon;
grant execute on function public.ensure_profile() to authenticated;

-- 4. Storage: buckets privados; cada quien solo toca su carpeta,
-- cuyo nombre es su id de usuario (<uid>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('progress-photos', 'progress-photos', false, 5242880, array['image/jpeg', 'image/png']),
  ('set-videos', 'set-videos', false, 104857600, array['video/mp4'])
on conflict (id) do nothing;

create policy "hierro83 own files" on storage.objects
  for all to authenticated
  using (
    bucket_id in ('progress-photos', 'set-videos')
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id in ('progress-photos', 'set-videos')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
