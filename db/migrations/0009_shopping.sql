-- Hierro 83 — 0009: lista del súper (precios anotados y preferencias).

-- Lo que compra cada quien y dónde solo lo ve su dueño, nunca el coach.

-- 1. Precios que la persona anotó.
create table public.shop_prices (
  id uuid primary key default gen_random_uuid(),
  -- Lo genera la pantalla: repetir la petición no crea otro precio.
  client_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  store text not null
    check (store in ('walmart', 'aurrera', 'soriana', 'chedraui', 'sams', 'mercado')),
  good text not null check (char_length(good) between 1 and 40),
  label text not null default '' check (char_length(label) <= 80),
  grams numeric not null check (grams > 0 and grams <= 50000),
  loose boolean not null,
  price numeric not null check (price > 0 and price <= 20000),
  seen_on date not null,
  source text not null default 'manual' check (source in ('manual', 'ticket')),
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);
create index on public.shop_prices (user_id, good, seen_on desc);
alter table public.shop_prices enable row level security;
grant select, insert, delete on public.shop_prices to authenticated;
create policy "shop_prices own all" on public.shop_prices
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 2. Tiendas y paradas que prefiere.
create table public.shop_prefs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  prefs jsonb not null check (jsonb_typeof(prefs) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.shop_prefs enable row level security;
grant select, insert, delete on public.shop_prefs to authenticated;
-- El upsert del Data API reescribe también user_id; RLS impide cambiarlo.
grant update (user_id, prefs, updated_at) on public.shop_prefs to authenticated;
create policy "shop_prefs own all" on public.shop_prefs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
