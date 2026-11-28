-- Bootstrap para um cluster PostgreSQL descartável sem Supabase.
-- O teste real via Auth e PostgREST no Supabase local continua obrigatório.
do $$
begin
  if current_setting('antaroth.test_disposable', true) is distinct from 'on'
      or inet_server_addr() is not null then
    raise exception 'Use um PostgreSQL descartável pela conexão Unix local.';
  end if;
end;
$$;

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable set search_path = ''
as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable set search_path = ''
as $$ select (auth.jwt() ->> 'sub')::uuid $$;
grant usage on schema auth to anon, authenticated;
