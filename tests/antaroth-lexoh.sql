begin;
do $$
begin
  if current_setting('antaroth.test_disposable', true) is distinct from 'on'
      or inet_server_addr() is not null then
    raise exception 'Use um PostgreSQL descartável pela conexão Unix local.';
  end if;
end;
$$;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000020'), ('00000000-0000-4000-8000-000000000021');
update public.antaroth_sheets set owner_id='00000000-0000-4000-8000-000000000020', access_enabled=true
where character_id='lexoh';
update public.antaroth_sheets set owner_id='00000000-0000-4000-8000-000000000021', access_enabled=true
where character_id='nyara';

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000020","role":"authenticated","is_anonymous":false}',true);
do $$
declare
  blank jsonb := '{"lexohVersion":1,"resources":{"level":null,"life":null,"corruption":null},"attributes":{"FOR":null,"AGI":null,"VIG":null,"INT":null,"SEN":null,"CAR":null},"overrides":{"lifeMax":null,"corruptionMax":null,"defense":null,"dodge":null,"block":null,"bp":null,"speed":null,"inventory":null},"skills":{},"entries":[],"notes":"","conditions":"","vigorByLevel":{},"mist":{"balance":null,"maximum":null,"sentinels":null,"spentTurn":0,"reactionUsed":false,"uses":{}},"dodgeMode":"class","opportunityDice":null}';
  partial jsonb := jsonb_set(blank,'{mist,balance}','0');
  invalid jsonb;
  operation uuid := gen_random_uuid();
  response jsonb;
begin
  if (select revision from public.antaroth_sheets where character_id='lexoh') is distinct from 0
    or exists (select 1 from public.antaroth_sheets where character_id<>'lexoh') then
    raise exception 'A leitura não isolou a ficha';
  end if;
  response := public.antaroth_write_sheet('lexoh',0,operation,1,partial,'save');
  if response ->> 'status' is distinct from 'saved' then raise exception 'Saldo zero não foi salvo'; end if;
  response := public.antaroth_write_sheet('lexoh',0,operation,1,partial,'save');
  if response ->> 'status' is distinct from 'replay' then raise exception 'Reenvio não idempotente'; end if;
  response := public.antaroth_write_sheet('lexoh',0,gen_random_uuid(),1,partial,'save');
  if response ->> 'status' is distinct from 'conflict' then raise exception 'Conflito não foi detectado'; end if;

  begin
    perform public.antaroth_write_sheet('lexoh',1,gen_random_uuid(),1,blank,'save');
    raise exception 'Documento vazio substituiu ficha preenchida';
  exception when invalid_parameter_value then
    if sqlerrm <> 'EMPTY_SHEET_DOCUMENT' then raise; end if;
  end;

  for invalid in select value from jsonb_array_elements(jsonb_build_array(
    partial || '{"nyaraVersion":1}', partial #- '{mist,balance}',
    jsonb_set(partial,'{mist,spentTurn}','1.5'), jsonb_set(partial,'{mist,uses}','[]'),
    jsonb_set(partial,'{opportunityDice}','"3d6"'), jsonb_set(partial,'{vigorByLevel}','{"1":"2"}')
  )) loop
    begin
      perform public.antaroth_write_sheet('lexoh',1,gen_random_uuid(),1,invalid,'save');
      raise exception 'Documento inválido aceito';
    exception when invalid_parameter_value then
      if sqlerrm <> 'INVALID_SHEET_DOCUMENT' then raise; end if;
    end;
  end loop;

  begin
    perform public.antaroth_write_sheet('nyara',0,gen_random_uuid(),1,partial,'save');
    raise exception 'A conta pôde gravar ficha alheia';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.antaroth_sheet_versions where character_id='lexoh') <> 1
      or (select document from public.antaroth_sheets where character_id='lexoh') is distinct from partial then
    raise exception 'Uma operação recusada alterou dados ou histórico';
  end if;

  response := public.antaroth_write_sheet('lexoh',1,gen_random_uuid(),1,
    jsonb_set(partial,'{resources,life}','12'),'save');
  if response ->> 'revision' is distinct from '2'
      or (select document from public.antaroth_sheet_versions where character_id='lexoh' and revision=1) is distinct from partial
      or (select document #> '{resources,life}' from public.antaroth_sheets where character_id='lexoh') is distinct from '12'::jsonb
      or (select document #> '{mist,balance}' from public.antaroth_sheets where character_id='lexoh') is distinct from '0'::jsonb then
    raise exception 'O preenchimento progressivo não preservou a versão anterior e os campos parciais';
  end if;
end;
$$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000021","role":"authenticated","is_anonymous":false}',true);
do $$
begin
  if exists (select 1 from public.antaroth_sheet_versions where character_id='lexoh')
    or exists (select 1 from public.antaroth_sheets where character_id='lexoh') then
    raise exception 'A conta alheia conseguiu ler Lexo’h';
  end if;
end;
$$;
rollback;
