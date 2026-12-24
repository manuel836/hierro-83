-- Hierro 83 — 0008: plan de alimentación a la medida y sus revisiones.

-- Las respuestas dejan ver señales de salud: solo las ve su dueño, nunca el
-- coach.

-- 1. El plan. Las metas por día viven en nutrition_targets.
create table public.nutrition_plans (
  -- Lo genera la pantalla: repetir la petición no crea otro plan.
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'archived')),
  started_on date not null,
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index nutrition_plans_one_active
  on public.nutrition_plans (user_id) where status = 'active';
create index on public.nutrition_plans (user_id);
alter table public.nutrition_plans enable row level security;
grant select, insert, delete on public.nutrition_plans to authenticated;
grant update (status, answers, state, updated_at)
  on public.nutrition_plans to authenticated;
create policy "nutrition_plans own all" on public.nutrition_plans
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 2. Revisión semanal: respuestas, sugerencias y lo que se aceptó.
create table public.nutrition_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.nutrition_plans(id) on delete cascade,
  week int not null check (week between 1 and 520),
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  suggestions jsonb not null check (jsonb_typeof(suggestions) = 'array'),
  accepted text[] not null default '{}',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (plan_id, week)
);
create index on public.nutrition_reviews (user_id);
alter table public.nutrition_reviews enable row level security;
grant select, insert, delete on public.nutrition_reviews to authenticated;
grant update (answers, suggestions, accepted, decided_at)
  on public.nutrition_reviews to authenticated;
create policy "nutrition_reviews own all" on public.nutrition_reviews
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.nutrition_plans p
      where p.id = nutrition_reviews.plan_id and p.user_id = (select auth.uid())
    )
  );

-- Las funciones siguientes corren con los permisos de quien llama (RLS) y
-- en una sola transacción: o se aplica todo, o nada.

-- 3. Fija las metas de los tres tipos de día.
-- p_targets: {"default": {kcal, proteinG, carbsG, fatG}, "training": …, "rest": …}.
create function public.set_nutrition_targets(p_user uuid, p_targets jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.nutrition_targets
    (user_id, applies_to, kcal, protein_g, carbs_g, fat_g, adaptive)
    select p_user, d.day,
      (p_targets -> d.day ->> 'kcal')::numeric,
      (p_targets -> d.day ->> 'proteinG')::numeric,
      (p_targets -> d.day ->> 'carbsG')::numeric,
      (p_targets -> d.day ->> 'fatG')::numeric,
      false
    from unnest(array['default', 'training', 'rest']) as d(day)
    on conflict (user_id, applies_to) do update set
      kcal = excluded.kcal,
      protein_g = excluded.protein_g,
      carbs_g = excluded.carbs_g,
      fat_g = excluded.fat_g,
      adaptive = false,
      updated_at = now();
end;
$$;

-- 4. Crea un plan y sus metas. Repetir con el mismo id no crea otro.
-- PT409 = HTTP 409 en PostgREST.
create function public.create_nutrition_plan(
  p_id uuid,
  p_user uuid,
  p_started_on date,
  p_answers jsonb,
  p_state jsonb,
  p_targets jsonb,
  p_replace boolean
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.nutrition_plans where id = p_id;
  if found then
    return p_id;
  end if;
  if p_replace then
    update public.nutrition_plans
      set status = 'archived', updated_at = now()
      where user_id = p_user and status = 'active';
  else
    perform 1 from public.nutrition_plans
      where user_id = p_user and status = 'active';
    if found then
      raise exception 'active_plan_exists' using errcode = 'PT409';
    end if;
  end if;
  insert into public.nutrition_plans (id, user_id, started_on, answers, state)
    values (p_id, p_user, p_started_on, p_answers, p_state);
  perform public.set_nutrition_targets(p_user, p_targets);
  return p_id;
end;
$$;

-- 5. Aplica lo aceptado de una revisión. false = ya estaba decidida.
-- p_was es el updated_at del plan que se leyó: si otro cambio llegó antes,
-- se rechaza en vez de pisarlo. p_targets nulo = las metas no cambian.
-- p_final falso la deja abierta: lo que por salud no espera ya se aplicó y
-- falta que la persona decida lo demás.
create function public.apply_nutrition_review(
  p_review uuid,
  p_was timestamptz,
  p_accepted text[],
  p_answers jsonb,
  p_state jsonb,
  p_targets jsonb,
  p_final boolean default true
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  v_plan uuid;
  v_user uuid;
  v_updated timestamptz;
begin
  select plan_id into v_plan from public.nutrition_reviews
    where id = p_review and decided_at is null
    for update;
  if v_plan is null then
    return false;
  end if;
  select user_id, updated_at into v_user, v_updated from public.nutrition_plans
    where id = v_plan
    for update;
  if v_updated is distinct from p_was then
    raise exception 'plan_changed' using errcode = 'PT409';
  end if;
  update public.nutrition_reviews
    set accepted = p_accepted, decided_at = case when p_final then now() end
    where id = p_review;
  update public.nutrition_plans
    set answers = p_answers, state = p_state, updated_at = now()
    where id = v_plan;
  if p_targets is not null then
    perform public.set_nutrition_targets(v_user, p_targets);
  end if;
  return true;
end;
$$;

-- 6. Pone o quita un alimento de una lista del plan activo. Un alimento no
-- puede ser favorito y a la vez no estar disponible o estar excluido.
-- false = no hay ese plan.
create function public.mark_nutrition_food(
  p_plan uuid,
  p_slug text,
  p_list text,
  p_on boolean
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  v_answers jsonb;
  v_key text;
  v_values jsonb;
begin
  if p_list not in ('unavailable', 'excluded', 'favorites') then
    raise exception 'invalid_list';
  end if;
  select answers into v_answers from public.nutrition_plans
    where id = p_plan and status = 'active'
    for update;
  if v_answers is null then
    return false;
  end if;
  foreach v_key in array array['unavailable', 'excluded', 'favorites'] loop
    -- La lista pedida y, al ponerlo, las que la contradicen.
    if v_key = p_list
      or (p_on and (v_key = 'favorites') <> (p_list = 'favorites'))
    then
      v_values := coalesce(v_answers -> v_key, '[]'::jsonb) - p_slug;
      if p_on and v_key = p_list then
        v_values := v_values || to_jsonb(p_slug);
      end if;
      v_answers := jsonb_set(v_answers, array[v_key], v_values);
    end if;
  end loop;
  update public.nutrition_plans
    set answers = v_answers, updated_at = now()
    where id = p_plan;
  return true;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.set_nutrition_targets(uuid, jsonb)',
    'public.create_nutrition_plan(uuid, uuid, date, jsonb, jsonb, jsonb, boolean)',
    'public.apply_nutrition_review(uuid, timestamptz, text[], jsonb, jsonb, jsonb, boolean)',
    'public.mark_nutrition_food(uuid, text, text, boolean)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
