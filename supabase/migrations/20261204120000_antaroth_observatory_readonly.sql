begin;

-- A conta é indicada pelo administrador depois do aceite da migração. Nenhuma
-- conta ou concessão é criada aqui.
create table antaroth_private.observatory_operator (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete cascade
);
alter table antaroth_private.observatory_operator enable row level security;
revoke all on antaroth_private.observatory_operator from public, anon, authenticated, service_role;

create role antaroth_observatory_reader nologin noinherit nobypassrls;
grant usage on schema public, antaroth_private to antaroth_observatory_reader;

-- O único acesso elevado a Auth é a verificação da própria sessão indicada
-- pelo JWT. A Data API continua a verificar assinatura e expiração do token.
create function antaroth_private.observatory_actor()
returns uuid
language sql
stable
security definer
set search_path = ''
begin atomic
  select operator.user_id
  from antaroth_private.observatory_operator as operator
  join auth.sessions as session on session.user_id = operator.user_id
  where operator.user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') = 'false'
    and session.id = case
      when (select auth.jwt()) ->> 'session_id'
        ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then ((select auth.jwt()) ->> 'session_id')::uuid
    end
    and (session.not_after is null or session.not_after > statement_timestamp())
    and not exists (
      select 1 from public.antaroth_sheets as sheet where sheet.owner_id = operator.user_id
    );
end;
revoke all on function antaroth_private.observatory_actor() from public, anon, authenticated, service_role;
grant execute on function antaroth_private.observatory_actor() to antaroth_observatory_reader;

-- As concessões existentes passam a ser usadas exclusivamente pelo observador.
-- A leitura direta e o histórico continuam sujeitos à regra de titularidade.
drop policy antaroth_authorized_observer_reads_sheet on public.antaroth_sheets;
drop policy antaroth_read_own_grants on antaroth_private.sheet_read_grants;
revoke select (reader_id, character_id) on antaroth_private.sheet_read_grants from authenticated;

grant select (reader_id, character_id) on antaroth_private.sheet_read_grants to antaroth_observatory_reader;
create policy antaroth_observatory_reads_own_grants
on antaroth_private.sheet_read_grants for select to antaroth_observatory_reader
using (reader_id = (select antaroth_private.observatory_actor()));

grant select (character_id, access_enabled, revision, schema_version, document, updated_at)
on public.antaroth_sheets to antaroth_observatory_reader;

create policy antaroth_observatory_reads_granted_sheet
on public.antaroth_sheets for select to antaroth_observatory_reader
using (access_enabled and exists (
  select 1 from antaroth_private.sheet_read_grants as permission
  where permission.character_id = antaroth_sheets.character_id
));

create function antaroth_private.observatory_sheets()
returns table (character_id text, revision bigint, schema_version integer, document jsonb, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if antaroth_private.observatory_actor() is null then
    raise exception using errcode = '42501', message = 'OBSERVATORY_FORBIDDEN';
  end if;

  return query
    select sheet.character_id, sheet.revision, sheet.schema_version, sheet.document, sheet.updated_at
    from public.antaroth_sheets as sheet
    order by sheet.character_id;
end
$$;

-- A função privada consulta as tabelas com um papel que possui somente as
-- colunas acima e respeita RLS. O wrapper público não eleva o executor.
grant antaroth_observatory_reader to current_user;
grant create on schema antaroth_private to antaroth_observatory_reader;
alter function antaroth_private.observatory_sheets() owner to antaroth_observatory_reader;
revoke create on schema antaroth_private from antaroth_observatory_reader;
revoke antaroth_observatory_reader from current_user;

revoke all on function antaroth_private.observatory_sheets() from public, anon, authenticated, service_role;
grant execute on function antaroth_private.observatory_sheets() to authenticated;

create function public.antaroth_observe_sheets()
returns table (character_id text, revision bigint, schema_version integer, document jsonb, updated_at timestamptz)
language sql
stable
security invoker
set search_path = ''
begin atomic
  select character_id, revision, schema_version, document, updated_at
  from antaroth_private.observatory_sheets();
end;

revoke all on function public.antaroth_observe_sheets() from public, anon, authenticated, service_role;
grant execute on function public.antaroth_observe_sheets() to authenticated;

commit;
