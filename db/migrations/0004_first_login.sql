-- Hierro 83 — 0004_first_login.sql
-- ensure_profile() fallaba con «not_authenticated» en la primera llamada
-- de cada conexión nueva a Neon: el primer acceso de una cuenta fallaba.
-- auth.uid() y auth.jwt() cargan la extensión pg_session_jwt al usarse
-- por primera vez, y si eso ocurre dentro de una función SECURITY DEFINER
-- los claims del JWT se borran. Por eso aquí se leen antes del ajuste
-- `request.jwt.claims`, que es de donde los toma la extensión.
-- Regla: en una función SECURITY DEFINER, leer los claims del ajuste.
create or replace function public.ensure_profile()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seed constant uuid := '00000000-0000-4000-8000-000000000001';
  -- Sin nombrar auth.jwt() en esta expresión: prepararla ya cargaría la
  -- extensión, antes de leer el ajuste. Ver la nota de arriba.
  v_claims jsonb := nullif(
    pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb;
  v_uid uuid;
  v_email text;
  v_from uuid;
  v_to uuid;
begin
  if v_claims is null then
    v_claims := auth.jwt();
  end if;
  v_uid := (v_claims ->> 'sub')::uuid;
  v_email := v_claims ->> 'email';
  if v_uid is null or v_email is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  insert into public.profiles (id, name, email)
  values (
    v_uid,
    coalesce(nullif(pg_catalog.split_part(v_email, '@', 1), ''), 'Atleta'),
    v_email
  )
  on conflict (id) do nothing;
  if not found then
    return;
  end if;

  insert into public.nutrition_targets
    (user_id, applies_to, kcal, protein_g, carbs_g, fat_g, adaptive)
  select v_uid, applies_to, kcal, protein_g, carbs_g, fat_g, adaptive
  from public.nutrition_targets where user_id = v_seed;

  for v_from in
    select id from public.workout_templates where user_id = v_seed
  loop
    insert into public.workout_templates (user_id, folder, name)
    select v_uid, folder, name from public.workout_templates where id = v_from
    returning id into v_to;
    insert into public.template_exercises
      (template_id, exercise_id, position, target_sets, target_rep_min,
       target_rep_max, target_rir, target_rest_s)
    select v_to, exercise_id, position, target_sets, target_rep_min,
           target_rep_max, target_rir, target_rest_s
    from public.template_exercises where template_id = v_from;
  end loop;
end;
$$;
