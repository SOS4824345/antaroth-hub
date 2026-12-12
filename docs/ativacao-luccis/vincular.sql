-- Somente depois de a migração estar registrada e a conta Luccis confirmada.
begin;
set local search_path = pg_catalog;

do $activate$
declare
  executor name := session_user;
  player uuid;
  observer uuid;
  temporary_role boolean;
  linked_revision bigint;
begin
  if current_user <> executor
    or not exists (select from supabase_migrations.schema_migrations where version = '20261212120000')
    or to_regprocedure('antaroth_private.validate_pre_luccis_document(text,integer,jsonb)') is null then
    raise exception 'Confira a sessão administrativa e o registro da migração.';
  end if;

  select id into strict player from auth.users
  where lower(email) = 'luccis@antaroth.invalid' and email_confirmed_at is not null and not is_anonymous
  for update;
  select u.id into strict observer
  from antaroth_private.observatory_operator o
  join auth.users u on u.id = o.user_id
  where lower(u.email) = 'alice@antaroth.invalid' and u.email_confirmed_at is not null and not u.is_anonymous;

  if player = observer
    or exists (select from antaroth_private.observatory_operator where user_id = player)
    or exists (select from public.antaroth_sheets where owner_id in (player, observer))
    or exists (select from antaroth_private.sheet_read_grants where character_id = 'luccis')
    or exists (select from public.antaroth_sheet_versions where character_id = 'luccis')
    or not exists (select from public.antaroth_sheets
      where character_id = 'luccis' and owner_id is null and not access_enabled
        and revision = 0 and document is null for update) then
    raise exception 'Titularidade, concessão ou revisão existente. Revise a ficha antes de seguir.';
  end if;

  temporary_role := not pg_has_role(executor, 'antaroth_sync_admin', 'SET');
  if temporary_role then
    if exists (select from pg_auth_members where roleid = 'antaroth_sync_admin'::regrole
      and member = executor::regrole and grantor = executor::regrole) then
      raise exception 'A concessão temporária substituiria uma associação existente.';
    end if;
    execute format('GRANT antaroth_sync_admin TO %I WITH INHERIT FALSE, SET TRUE, ADMIN FALSE GRANTED BY %I',
      executor, executor);
  end if;
  set local role antaroth_sync_admin;
  linked_revision := antaroth_private.transfer_sheet('luccis', null, player, true, 'Vínculo inicial de Luccis');
  reset role;
  if temporary_role then
    execute format('REVOKE antaroth_sync_admin FROM %I GRANTED BY %I', executor, executor);
  end if;

  if linked_revision <> 0 then
    raise exception 'O vínculo inicial precisa preservar a revisão zero.';
  end if;
  insert into antaroth_private.sheet_read_grants (reader_id, character_id) values (observer, 'luccis');
end
$activate$;

commit;
