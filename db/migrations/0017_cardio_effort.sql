-- Hierro 83 — 0017: qué tan fuerte fue cada cardio.

-- La tabla ya existe (0001) con RLS y permisos. Lo anotado antes queda sin esfuerzo.
alter table public.cardio_logs add column effort text check (effort in ('easy','medium','hard'));
