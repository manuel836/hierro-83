-- Hierro 83 — 0006: nutrición ampliada y programas de fuerza.

-- 1. Alimentos. Porciones caseras: [{"label": "1 pieza", "grams": 50}].
alter table public.foods
  add column brand text not null default '' check (char_length(brand) <= 120),
  add column category text not null default '',
  add column portions jsonb not null default '[]'
    check (jsonb_typeof(portions) = 'array'),
  -- Id estable de un alimento de la biblioteca compartida; solo de ella.
  add column slug text unique check (slug is null or user_id is null);
-- Un código por persona: escanear otra vez el mismo producto lo reutiliza.
create unique index foods_one_barcode_per_user
  on public.foods (user_id, barcode) where barcode is not null;

create table public.favorite_foods (
  user_id uuid not null references public.profiles(id) on delete cascade,
  food_id uuid not null references public.foods(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, food_id)
);

-- 2. Comidas guardadas («mi desayuno»): se registran completas de un toque.
create table public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.saved_meals (user_id, name);
create table public.saved_meal_items (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references public.saved_meals(id) on delete cascade,
  food_id uuid not null references public.foods(id) on delete cascade,
  servings numeric(7, 2) not null check (servings > 0),
  position int not null default 0
);
create index on public.saved_meal_items (meal_id, position);

-- 3. Programas. `config` guarda el método y los máximos de entrenamiento;
-- `prescription`, los ejercicios del día con su peso ya calculado. Los
-- tipos están en lib/programs/types.ts.
alter table public.programs
  add column slug text,
  add column started_on date,
  add column config jsonb not null default '{}';
alter table public.program_days
  add column prescription jsonb not null default '[]'
    check (jsonb_typeof(prescription) = 'array');
grant update (started_on, config) on public.programs to authenticated;
-- Un solo programa propio activo; los que asigna un coach no cuentan.
create unique index programs_one_active_own
  on public.programs (user_id) where status = 'active' and slug is not null;
-- Series previstas de un ejercicio en una sesión, copiadas del programa.
alter table public.session_exercises
  add column planned_sets jsonb not null default '[]'
    check (jsonb_typeof(planned_sets) = 'array');

-- 4. Permisos de las tablas nuevas.
alter table public.favorite_foods enable row level security;
alter table public.saved_meals enable row level security;
alter table public.saved_meal_items enable row level security;
grant select, insert, update, delete
  on public.favorite_foods, public.saved_meals, public.saved_meal_items
  to authenticated;
create policy "favorite_foods own all" on public.favorite_foods
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.foods f where f.id = favorite_foods.food_id)
  );
create policy "saved_meals own all" on public.saved_meals
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "saved_meal_items own via meal" on public.saved_meal_items
  for all to authenticated
  using (exists (
    select 1 from public.saved_meals m
    where m.id = saved_meal_items.meal_id and m.user_id = auth.uid()
  ))
  with check (
    exists (
      select 1 from public.saved_meals m
      where m.id = saved_meal_items.meal_id and m.user_id = auth.uid()
    )
    and exists (select 1 from public.foods f where f.id = saved_meal_items.food_id)
  );
-- Registrar el alimento propio de otra persona le impediría borrarlo.
drop policy "food_logs own all" on public.food_logs;
create policy "food_logs own all" on public.food_logs
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.foods f where f.id = food_logs.food_id)
  );
