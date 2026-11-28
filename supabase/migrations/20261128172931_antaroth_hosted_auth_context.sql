begin;

-- O papel escritor não recebe USAGE no esquema gerenciado auth em produção.
-- O corpo SQL vincula as funções do Auth por OID na criação, sem elevar o executor.
create function antaroth_private.session_actor()
returns table (user_id uuid, is_anonymous boolean)
language sql
stable
security invoker
set search_path = ''
begin atomic
  select auth.uid(), coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true';
end;

revoke all on function antaroth_private.session_actor() from public, anon, authenticated, service_role;
grant execute on function antaroth_private.session_actor() to antaroth_sync_writer;

grant antaroth_sync_writer to current_user with set true;
grant create on schema antaroth_private to antaroth_sync_writer;
set local role antaroth_sync_writer;

do $migration$
declare
  original text := pg_get_functiondef(
    'antaroth_private.write_sheet(text,bigint,uuid,integer,jsonb,text)'::regprocedure
  );
  revised text := replace(original,
    'actor uuid := auth.uid();',
    E'actor uuid;\n  anonymous_actor boolean;');
begin
  revised := replace(revised,
    'if actor is null or coalesce(auth.jwt() ->> ''is_anonymous'', ''false'') = ''true'' then',
    E'select user_id, is_anonymous into actor, anonymous_actor from antaroth_private.session_actor();\n  if actor is null or anonymous_actor then');
  if revised = original or strpos(revised, 'auth.uid()') > 0 or strpos(revised, 'auth.jwt()') > 0
      or strpos(revised, 'from antaroth_private.session_actor()') = 0 then
    raise exception 'A definição de write_sheet não corresponde à versão esperada';
  end if;
  execute revised;
end
$migration$;

reset role;
revoke create on schema antaroth_private from antaroth_sync_writer;
revoke antaroth_sync_writer from current_user;

commit;
