-- Apenas no cluster descartável provisionado pelo bootstrap de testes.
\set ON_ERROR_STOP on
begin;

do $$
begin
  if current_setting('antaroth.test_disposable', true) is distinct from 'on'
      or inet_server_addr() is not null then
    raise exception 'Use um PostgreSQL descartável pela conexão Unix local.';
  end if;
end;
$$;

insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002'),
  ('00000000-0000-4000-8000-000000000003');
update public.antaroth_sheets set owner_id = '00000000-0000-4000-8000-000000000001', access_enabled = true
where character_id = 'eblis';
update public.antaroth_sheets set owner_id = '00000000-0000-4000-8000-000000000002', access_enabled = true
where character_id = 'nyara';

create function pg_temp.antaroth_fixture(notes text)
returns jsonb language sql
as $$
  select jsonb_build_object(
    'eblisVersion', 1,
    'identification', '{"name":"Eblis"}'::jsonb,
    'resources', '{"level":1,"life":null,"corruption":0}'::jsonb,
    'attributes', '{"FOR":0,"AGI":0,"VIG":0,"INT":0,"SEN":0,"CAR":0}'::jsonb,
    'vigorByLevel', '{}'::jsonb, 'skills', '{}'::jsonb, 'overrides', '{}'::jsonb,
    'dogmas', '{}'::jsonb, 'death', '{}'::jsonb, 'rites', '{}'::jsonb,
    'entries', '[]'::jsonb, 'conditions', '', 'notes', notes,
    'campoFicticio', '{"preservar":true}'::jsonb
  );
$$;

set local role anon;
do $$
begin
  begin
    perform 1 from public.antaroth_sheets;
    raise exception 'anon recebeu SELECT';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.antaroth_write_sheet('eblis', 0, gen_random_uuid(), 1, '{}'::jsonb, 'save');
    raise exception 'anon recebeu EXECUTE';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","is_anonymous":true}', true);
do $$
begin
  if exists(select 1 from public.antaroth_sheets) then raise exception 'JWT anônimo leu ficha'; end if;
  begin
    perform public.antaroth_write_sheet('eblis', 0, gen_random_uuid(), 1, '{}'::jsonb, 'save');
    raise exception 'JWT anônimo escreveu ficha';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","is_anonymous":false}', true);
do $$
declare
  first_id uuid := gen_random_uuid();
  response jsonb;
begin
  if (select count(*) from public.antaroth_sheets) <> 1 then raise exception 'RLS vazou fichas'; end if;
  if not exists (select 1 from public.antaroth_sheets
                 where character_id = 'eblis' and revision = 0 and document is null) then
    raise exception 'ficha inicial autorizada deve ser distinta da falta de vínculo';
  end if;
  begin
    update public.antaroth_sheets set access_enabled = false;
    raise exception 'UPDATE direto permitido';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.antaroth_write_sheet('nyara', 0, gen_random_uuid(), 1, '{}'::jsonb, 'save');
    raise exception 'escrita em personagem alheio permitida';
  exception when insufficient_privilege then null;
  end;

  response := public.antaroth_write_sheet('eblis', 0, first_id, 1, pg_temp.antaroth_fixture('Origem fictícia'), 'migrate');
  if response->>'status' is distinct from 'saved' or response->>'revision' is distinct from '1' then
    raise exception 'migração inicial: %', response;
  end if;

  begin
    perform public.antaroth_write_sheet('eblis', 1, gen_random_uuid(), 1, pg_temp.antaroth_fixture('   '), 'save');
    raise exception 'ficha inicial gravada sobre ficha preenchida';
  exception when invalid_parameter_value then
    if sqlerrm <> 'EMPTY_SHEET_DOCUMENT' then raise; end if;
  end;
  begin
    perform public.antaroth_write_sheet('eblis', 1, gen_random_uuid(), 1,
      pg_temp.antaroth_fixture('Válido') || '{"campo":{"__proto__":{}}}'::jsonb, 'save');
    raise exception 'chave reservada aceita';
  exception when invalid_parameter_value then
    if sqlerrm <> 'INVALID_SHEET_DOCUMENT' then raise; end if;
  end;
  begin
    perform public.antaroth_write_sheet('eblis', 1, gen_random_uuid(), 9, pg_temp.antaroth_fixture('Incompatível'), 'save');
    raise exception 'schema futuro aceito';
  exception when invalid_parameter_value then
    if sqlerrm <> 'UNSUPPORTED_SHEET_SCHEMA' then raise; end if;
  end;

  response := public.antaroth_write_sheet('eblis', 1, gen_random_uuid(), 1, pg_temp.antaroth_fixture('Segunda versão'), 'save');
  if response->>'revision' is distinct from '2' then raise exception 'segunda versão: %', response; end if;

  response := public.antaroth_write_sheet('eblis', 1, gen_random_uuid(), 1, pg_temp.antaroth_fixture('Versão antiga'), 'save');
  if response->>'status' is distinct from 'conflict' or response->>'current_revision' is distinct from '2' then
    raise exception 'conflito esperado: %', response;
  end if;
  response := public.antaroth_write_sheet('eblis', 2, gen_random_uuid(), 1, pg_temp.antaroth_fixture('Nova origem'), 'migrate');
  if response->>'status' is distinct from 'conflict' then raise exception 'migração substituiu ficha'; end if;

  response := public.antaroth_write_sheet('eblis', 0, first_id, 1, pg_temp.antaroth_fixture('Origem fictícia'), 'migrate');
  if response->>'status' is distinct from 'replay' or response->>'revision' is distinct from '1'
    or response->>'current_revision' is distinct from '2' then raise exception 'repetição: %', response; end if;
  begin
    perform public.antaroth_write_sheet('eblis', 0, first_id, 1, pg_temp.antaroth_fixture('Conteúdo trocado'), 'migrate');
    raise exception 'operação reutilizada com outro conteúdo';
  exception when invalid_parameter_value then
    if sqlerrm <> 'OPERATION_ID_REUSED' then raise; end if;
  end;

  if (select count(*) from public.antaroth_sheet_versions) <> 2 then raise exception 'histórico duplicado'; end if;
  if (select document #>> '{campoFicticio,preservar}' from public.antaroth_sheets) is distinct from 'true' then
    raise exception 'campo desconhecido perdido';
  end if;
end;
$$;

reset role;
create function pg_temp.antaroth_simulate_history_failure()
returns trigger language plpgsql as $$
begin
  raise exception using errcode = '23514', message = 'HISTORY_FAILURE_FIXTURE';
end;
$$;
create trigger antaroth_test_history_fail before insert on public.antaroth_sheet_versions
for each row execute function pg_temp.antaroth_simulate_history_failure();

set local role authenticated;
do $$
begin
  begin
    perform public.antaroth_write_sheet('eblis', 2, gen_random_uuid(), 1, pg_temp.antaroth_fixture('Não gravar'), 'restore');
    raise exception 'falha de histórico não simulada';
  exception when check_violation then
    if sqlerrm <> 'HISTORY_FAILURE_FIXTURE' then raise; end if;
  end;
  if (select revision from public.antaroth_sheets) is distinct from 2
    or (select count(*) from public.antaroth_sheet_versions) <> 2 then
    raise exception 'snapshot e histórico divergem após falha';
  end if;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","is_anonymous":false}', true);
do $$
begin
  if exists (select 1 from public.antaroth_sheets where character_id = 'eblis')
    or exists (select 1 from public.antaroth_sheet_versions) then raise exception 'histórico visível a outra conta'; end if;
end;
$$;

reset role;
update public.antaroth_sheets set access_enabled = false where character_id = 'eblis';
do $$
begin
  begin
    update public.antaroth_sheets set owner_id = '00000000-0000-4000-8000-000000000002'
    where character_id = 'eblis';
    raise exception 'o histórico mudou de dono';
  exception when check_violation then null;
  end;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","is_anonymous":false}', true);
do $$
begin
  if exists (select 1 from public.antaroth_sheets) or exists (select 1 from public.antaroth_sheet_versions) then
    raise exception 'sessão revogada leu dados';
  end if;
  begin
    perform public.antaroth_write_sheet('eblis', 2, gen_random_uuid(), 1, pg_temp.antaroth_fixture('Revogado'), 'save');
    raise exception 'sessão revogada escreveu dados';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
drop trigger antaroth_test_history_fail on public.antaroth_sheet_versions;
update public.antaroth_sheets set access_enabled = true where character_id = 'eblis';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","is_anonymous":false}', true);
do $$
begin
  if exists (select 1 from public.antaroth_sheets) or exists (select 1 from public.antaroth_sheet_versions) then
    raise exception 'conta de leitura já recebeu acesso sem autorização';
  end if;
  begin
    insert into antaroth_private.sheet_read_grants (reader_id, character_id)
    values ('00000000-0000-4000-8000-000000000003', 'eblis');
    raise exception 'conta concedeu leitura à própria conta';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
insert into antaroth_private.sheet_read_grants (reader_id, character_id)
values ('00000000-0000-4000-8000-000000000003', 'eblis');

set local role authenticated;
do $$
begin
  if (select array_agg(character_id) from public.antaroth_sheets) is distinct from array['eblis']
    or (select count(*) from public.antaroth_sheet_versions) <> 2 then
    raise exception 'autorização de leitura extrapolou o vínculo ou não inclui o histórico';
  end if;
  begin
    perform public.antaroth_write_sheet('eblis', 2, gen_random_uuid(), 1, pg_temp.antaroth_fixture('Só leitura'), 'save');
    raise exception 'conta de leitura escreveu dados';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","is_anonymous":false}', true);
do $$
begin
  begin
    perform antaroth_private.transfer_sheet('eblis', '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002', true, 'Transferência não autorizada');
    raise exception 'titular transferiu ficha sem o papel administrativo';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
set local role antaroth_sync_admin;
do $$
begin
  begin
    perform antaroth_private.transfer_sheet('eblis', '00000000-0000-4000-8000-000000000003',
      '00000000-0000-4000-8000-000000000002', true, 'Titular incorreto');
    raise exception 'transferência aceita com titular incorreto';
  exception when serialization_failure then
    if sqlerrm <> 'SHEET_TRANSFER_CONFLICT' then raise; end if;
  end;
  if antaroth_private.transfer_sheet('eblis', '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002', true, 'Transferência fictícia') is distinct from 2 then
    raise exception 'transferência administrativa perdeu a revisão';
  end if;
  if (select count(*) from antaroth_private.sheet_transfers) <> 1
    or not exists (
      select 1 from antaroth_private.sheet_transfers
      where character_id = 'eblis' and revision = 2 and actor_db_login = session_user
        and previous_owner_id = '00000000-0000-4000-8000-000000000001'
        and new_owner_id = '00000000-0000-4000-8000-000000000002'
    ) then
    raise exception 'transferência não foi auditada com as identidades e revisão corretas';
  end if;
end;
$$;

reset role;
set local role authenticated;
do $$
begin
  if exists (select 1 from public.antaroth_sheets) or exists (select 1 from public.antaroth_sheet_versions) then
    raise exception 'antigo titular manteve leitura';
  end if;
  begin
    perform public.antaroth_write_sheet('eblis', 2, gen_random_uuid(), 1, pg_temp.antaroth_fixture('Antigo titular'), 'save');
    raise exception 'antigo titular manteve escrita';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","is_anonymous":false}', true);
do $$
declare
  restored_document jsonb;
  base bigint;
  response jsonb;
begin
  if (select document ->> 'notes' from public.antaroth_sheets where character_id = 'eblis') is distinct from 'Segunda versão'
    or (select count(*) from public.antaroth_sheet_versions) <> 2 then
    raise exception 'novo titular não recebeu a ficha e o histórico preservados';
  end if;
  for base in 2..33 loop
    if public.antaroth_write_sheet('eblis', base, gen_random_uuid(), 1, pg_temp.antaroth_fixture('Revisão ' || base), 'save')
      ->> 'status' is distinct from 'saved' then raise exception 'novo titular não conseguiu gravar'; end if;
  end loop;
  select document into restored_document from public.antaroth_sheet_versions
  where character_id = 'eblis' and revision = 1;
  if restored_document is null then raise exception 'revisão original excluída'; end if;
  response := public.antaroth_write_sheet('eblis', 34, gen_random_uuid(), 1, restored_document, 'restore');
  if response ->> 'revision' is distinct from '35'
    or (select count(*) from public.antaroth_sheet_versions) <> 35
    or (select document from public.antaroth_sheets where character_id = 'eblis') is distinct from restored_document then
    raise exception 'retenção de todas as versões ou recuperação remota falhou';
  end if;
end;
$$;

reset role;
delete from antaroth_private.sheet_read_grants
where reader_id = '00000000-0000-4000-8000-000000000003' and character_id = 'eblis';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","is_anonymous":false}', true);
do $$
begin
  if exists (select 1 from public.antaroth_sheets) or exists (select 1 from public.antaroth_sheet_versions) then
    raise exception 'revogação da leitura não removeu o acesso';
  end if;
end;
$$;

rollback;
select 'RLS, versões, idempotência, conflito, atomicidade e administração: OK' as validation;
