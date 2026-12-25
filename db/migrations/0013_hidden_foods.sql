-- Hierro 83 — 0013: borrar un alimento propio sin perder el diario.

-- Lo registrado y las comidas guardadas lo siguen usando: solo deja de salir al buscar.
alter table public.foods add column hidden_at timestamptz;
