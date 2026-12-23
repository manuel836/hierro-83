-- Hierro 83 — 0003_accounts.sql
-- Cuentas reales sobre Neon: permisos, políticas que faltaban y perfil
-- al entrar. Necesita el Data API de Neon activo: crea los roles
-- `authenticated` y `anonymous` y las funciones auth.uid() y auth.jwt().

-- 1. Permisos de tabla. RLS limita las filas; sin sesión, nada.
revoke all on all tables in schema public from anonymous, authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- El perfil lo crea ensure_profile() con el correo verificado; nadie
-- puede ponerse el correo de otra persona.
revoke insert, update on public.profiles from authenticated;
grant update (name, units, language, gym_id, updated_at) on public.profiles to authenticated;
-- El correo solo se muestra. Si fuera único, un perfil viejo dejaría
-- fuera a quien vuelve a registrarse con el mismo correo.
alter table public.profiles drop constraint profiles_email_key;

-- 2. PRs: recomputePrs escribe con la sesión del usuario.
create policy "prs own insert" on public.personal_records
  for insert to authenticated with check (user_id = auth.uid());
create policy "prs own update" on public.personal_records
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "prs own delete" on public.personal_records
  for delete to authenticated using (user_id = auth.uid());

-- 3. Una serie solo puede ir en una sesión propia, y una foto solo
-- puede señalar a la carpeta propia.
drop policy "sets own all" on public.sets;
create policy "sets own all" on public.sets
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid() and exists (
      select 1 from public.workout_sessions s
      where s.id = sets.session_id and s.user_id = auth.uid()
    )
    and exists (select 1 from public.exercises e where e.id = sets.exercise_id)
  );
-- Igual con las plantillas: solo ejercicios que el usuario puede ver. Si
-- no, usar el de otra persona le impediría borrarlo (on delete restrict).
drop policy "template_exercises own via template" on public.template_exercises;
create policy "template_exercises own via template" on public.template_exercises
  for all to authenticated
  using (exists (
    select 1 from public.workout_templates t
    where t.id = template_exercises.template_id and t.user_id = auth.uid()
  ))
  with check (
    exists (
      select 1 from public.workout_templates t
      where t.id = template_exercises.template_id and t.user_id = auth.uid()
    )
    and exists (
      select 1 from public.exercises e where e.id = template_exercises.exercise_id
    )
  );
drop policy "photos own all" on public.progress_photos;
create policy "photos own all" on public.progress_photos
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and starts_with(storage_path, auth.uid()::text || '/')
  );

-- 4. Coaching. Antes, cualquier cuenta podía nombrarse coach de otra y
-- leer todos sus datos. Ahora el vínculo lo crea el CLIENTE, que es
-- quien da el acceso; cualquiera de los dos puede terminarlo.
drop policy "coach_clients coach writes" on public.coach_clients;
create policy "coach_clients client grants" on public.coach_clients
  for insert to authenticated with check (client_id = auth.uid());
create policy "coach_clients either ends" on public.coach_clients
  for delete to authenticated
  using (client_id = auth.uid() or coach_id = auth.uid());
-- Terminar sin borrar conserva mensajes y check-ins. Cualquiera de los
-- dos termina el vínculo; solo el cliente puede reactivarlo.
create policy "coach_clients either closes" on public.coach_clients
  for update to authenticated
  using (client_id = auth.uid() or coach_id = auth.uid())
  with check (
    client_id = auth.uid() or (coach_id = auth.uid() and status <> 'active')
  );
revoke update on public.coach_clients from authenticated;
grant update (status, updated_at) on public.coach_clients to authenticated;

drop policy "programs coach writes own" on public.programs;
create policy "programs coach writes own" on public.programs
  for all to authenticated
  using (coach_id = auth.uid() and public.is_active_coach(auth.uid(), user_id))
  with check (
    coach_id = auth.uid() and public.is_active_coach(auth.uid(), user_id)
  );
-- Un programa no cambia de dueño ni de autor.
revoke update on public.programs from authenticated;
grant update (name, weeks, status, updated_at) on public.programs to authenticated;
revoke execute on function public.is_active_coach(uuid, uuid) from public;
grant execute on function public.is_active_coach(uuid, uuid) to authenticated;

drop policy "reviews coach writes" on public.session_reviews;
create policy "reviews coach reads" on public.session_reviews
  for select to authenticated using (coach_id = auth.uid());
create policy "reviews coach creates" on public.session_reviews
  for insert to authenticated with check (
    coach_id = auth.uid()
    and public.is_active_coach(auth.uid(), client_id)
    and exists (
      select 1 from public.workout_sessions s
      where s.id = session_reviews.session_id
        and s.user_id = session_reviews.client_id
    )
  );
create policy "reviews coach edits" on public.session_reviews
  for update to authenticated
  using (coach_id = auth.uid()) with check (coach_id = auth.uid());
create policy "reviews either deletes" on public.session_reviews
  for delete to authenticated
  using (client_id = auth.uid() or coach_id = auth.uid());
revoke update on public.session_reviews from authenticated;
grant update (feedback, next_session_note, updated_at) on public.session_reviews to authenticated;

drop policy "check_ins coach creates" on public.check_ins;
create policy "check_ins coach creates" on public.check_ins
  for insert to authenticated with check (
    coach_id = auth.uid() and exists (
      select 1 from public.coach_clients cc
      where cc.id = check_ins.coach_client_id
        and cc.coach_id = auth.uid()
        and cc.client_id = check_ins.client_id
        and cc.status = 'active'
    )
  );
revoke update on public.check_ins from authenticated;
grant update (answers, photo_path, status, updated_at) on public.check_ins to authenticated;

-- 5. Perfil. /api/auth/verify-code la llama en cada acceso. Al crear la
-- cuenta copia las plantillas y los objetivos semilla, porque la app
-- aún no tiene pantalla para crear plantillas. El peso semilla no se
-- copia: es un dato personal. SECURITY DEFINER porque RLS oculta las
-- filas semilla; no recibe parámetros y solo actúa sobre auth.uid().
create function public.ensure_profile()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seed constant uuid := '00000000-0000-4000-8000-000000000001';
  v_uid uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_from uuid;
  v_to uuid;
begin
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
revoke all on function public.ensure_profile() from public, anonymous;
grant execute on function public.ensure_profile() to authenticated;
