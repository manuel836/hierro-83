-- Lo que Neon crea al activar el Data API.
create role authenticator login password 'local' noinherit;
create role authenticated nologin;
create role anonymous nologin;
grant authenticated, anonymous to authenticator;
create schema auth;
create schema neon_auth;
grant usage on schema auth to authenticated, anonymous;
create function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.user_id() returns text language sql stable as
  $$ select auth.jwt() ->> 'sub' $$;
create function auth.uid() returns uuid language sql stable as
  $$ select (auth.jwt() ->> 'sub')::uuid $$;
-- Permisos amplios por defecto, como en Neon: 0003 los recorta.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
