-- Executar antes da migração, depois da migração e depois do vínculo.
begin read only;
set local search_path = pg_catalog;

select version, name
from supabase_migrations.schema_migrations
order by version;

do $verify$
declare
  target oid;
  check_acl record;
  migrated boolean := exists (
    select 1 from supabase_migrations.schema_migrations where version = '20261212120000'
  );
begin
  if not exists (
    select 1 from supabase_migrations.schema_migrations where version = '20261202120000'
  ) or to_regprocedure('antaroth_private.validate_prior_character_document(text,integer,jsonb)') is null
    or to_regprocedure('antaroth_private.has_prior_character_content(jsonb)') is null
    or migrated is distinct from (
      to_regprocedure('antaroth_private.validate_pre_luccis_document(text,integer,jsonb)') is not null
      and to_regprocedure('antaroth_private.has_pre_luccis_content(jsonb)') is not null
    )
    or (not migrated and (
      to_regprocedure('antaroth_private.validate_pre_luccis_document(text,integer,jsonb)') is not null
      or to_regprocedure('antaroth_private.has_pre_luccis_content(jsonb)') is not null
    )) then
    raise exception 'O histórico e as funções de validação divergem. Interrompa a ativação.';
  end if;

  for check_acl in
    select * from (values
      ('public.antaroth_observe_sheets()', 'authenticated', null),
      ('public.antaroth_comms_audience()', 'authenticated', null),
      ('public.antaroth_comms_history()', 'authenticated', null),
      ('public.antaroth_comms_inbox(text)', 'authenticated', null),
      ('public.antaroth_comms_pin(uuid,boolean)', 'authenticated', null),
      ('public.antaroth_comms_read(text,uuid)', 'authenticated', null),
      ('public.antaroth_comms_send(uuid,text,text,text,text[])', 'authenticated', null),
      ('antaroth_private.observatory_sheets()', 'authenticated', 'antaroth_observatory_reader'),
      ('antaroth_private.comms_audience()', 'authenticated', 'antaroth_comms_agent'),
      ('antaroth_private.comms_history()', 'authenticated', 'antaroth_comms_agent'),
      ('antaroth_private.comms_inbox(text)', 'authenticated', 'antaroth_comms_agent'),
      ('antaroth_private.comms_pin(uuid,boolean)', 'authenticated', 'antaroth_comms_agent'),
      ('antaroth_private.comms_read(text,uuid)', 'authenticated', 'antaroth_comms_agent'),
      ('antaroth_private.comms_send(uuid,text,text,text,text[])', 'authenticated', 'antaroth_comms_agent'),
      ('antaroth_private.validate_document(text,integer,jsonb)', 'antaroth_sync_writer', null),
      ('antaroth_private.has_sheet_content(jsonb)', 'antaroth_sync_writer', null),
      ('antaroth_private.transfer_sheet(text,uuid,uuid,boolean,text)', 'antaroth_sync_admin', 'antaroth_transfer_writer')
    ) as expected(signature, execute_role, definer_owner)
  loop
    target := to_regprocedure(check_acl.signature);
    if target is null
      or not has_function_privilege(check_acl.execute_role, target, 'EXECUTE')
      or has_function_privilege(check_acl.execute_role, target, 'EXECUTE WITH GRANT OPTION')
      or has_function_privilege('anon', target, 'EXECUTE')
      or has_function_privilege('service_role', target, 'EXECUTE')
      or (check_acl.execute_role <> 'authenticated' and has_function_privilege('authenticated', target, 'EXECUTE'))
      or exists (
        select from pg_proc p
        cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where p.oid = target and (a.grantor <> p.proowner
          or a.grantee not in (p.proowner, check_acl.execute_role::regrole))
      )
      or not exists (
        select from pg_proc p
        where p.oid = target and p.prosecdef = (check_acl.definer_owner is not null)
          and (check_acl.definer_owner is null or (pg_get_userbyid(p.proowner) = check_acl.definer_owner
            and p.proconfig = array['search_path=""']))
      ) then
      raise exception 'ACL efetiva ou proprietário divergente em %.', check_acl.signature;
    end if;
  end loop;

  if migrated and exists (
    select from unnest(array[
      'antaroth_private.validate_pre_luccis_document(text,integer,jsonb)',
      'antaroth_private.has_pre_luccis_content(jsonb)'
    ]) as saved(signature)
    cross join lateral (select to_regprocedure(saved.signature) as id) as fn
    where not has_function_privilege('antaroth_sync_writer', fn.id, 'EXECUTE')
      or has_function_privilege('anon', fn.id, 'EXECUTE')
      or has_function_privilege('authenticated', fn.id, 'EXECUTE')
      or has_function_privilege('service_role', fn.id, 'EXECUTE')
  ) then
    raise exception 'ACL efetiva divergente nos validadores preservados.';
  end if;
end
$verify$;

select s.character_id, s.access_enabled, s.revision,
  md5(s.owner_id::text) as titular,
  md5(s.document::text) as documento,
  (select count(*) from public.antaroth_sheet_versions v where v.character_id = s.character_id) as revisoes,
  (select md5(string_agg(md5(to_jsonb(v)::text), ',' order by v.revision))
   from public.antaroth_sheet_versions v where v.character_id = s.character_id) as historico,
  (select md5(string_agg(md5(to_jsonb(g)::text), ',' order by g.reader_id))
   from antaroth_private.sheet_read_grants g where g.character_id = s.character_id) as concessoes
from public.antaroth_sheets s
order by s.character_id;

select
  exists (select from antaroth_private.observatory_operator o join auth.users u on u.id = o.user_id
      where lower(u.email) = 'alice@antaroth.invalid' and u.email_confirmed_at is not null
        and not u.is_anonymous) as alice_confirmada,
  exists (select from public.antaroth_sheets s join auth.users u on u.id = s.owner_id
      where s.character_id = 'luccis' and s.access_enabled and s.revision = 0 and s.document is null
        and lower(u.email) = 'luccis@antaroth.invalid' and u.email_confirmed_at is not null
        and not u.is_anonymous) as luccis_vinculado_vazio,
  exists (select from antaroth_private.sheet_read_grants g join antaroth_private.observatory_operator o on o.user_id = g.reader_id
      join auth.users u on u.id = o.user_id
      where g.character_id = 'luccis' and lower(u.email) = 'alice@antaroth.invalid') as alice_consulta_luccis;
commit;
