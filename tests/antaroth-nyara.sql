begin;
do $$
begin
  if current_setting('antaroth.test_disposable', true) is distinct from 'on'
      or inet_server_addr() is not null then
    raise exception 'Use um PostgreSQL descartável pela conexão Unix local.';
  end if;
end;
$$;

insert into auth.users (id) values ('00000000-0000-4000-8000-000000000011'), ('00000000-0000-4000-8000-000000000012');
update public.antaroth_sheets set owner_id = '00000000-0000-4000-8000-000000000011', access_enabled = true
where character_id = 'eblis';
update public.antaroth_sheets set owner_id = '00000000-0000-4000-8000-000000000012', access_enabled = true
where character_id = 'nyara';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000012","is_anonymous":false}', true);
do $$
declare
  blank jsonb := '{"nyaraVersion":1,"attributes":{"FOR":null,"AGI":null,"VIG":null,"INT":null,"SEN":null,"CAR":null},
      "resources":{"level":null,"life":null,"corruption":null},
      "overrides":{"lifeMax":null,"corruptionMax":null,"defense":null,"dodge":null,"block":null,"bp":null,"speed":null,"inventory":null},
      "skills":{},"entries":[],"notes":"","conditions":""}';
  full_sheet jsonb := blank || '{"skills":{"atletismo":{"attribute":"AGI","trained":false}}}'::jsonb;
  operation uuid := gen_random_uuid();
  response jsonb;
  bad jsonb;
begin
  if (select revision from public.antaroth_sheets where character_id = 'nyara') is distinct from 0
    or exists (select 1 from public.antaroth_sheets where character_id = 'eblis') then
    raise exception 'A leitura não respeitou a titularidade';
  end if;
  begin
    perform public.antaroth_write_sheet('eblis', 0, operation, 1, full_sheet, 'save');
    raise exception 'Escrita cruzada permitida';
  exception when insufficient_privilege then null;
  end;

  response := public.antaroth_write_sheet('nyara', 0, operation, 1, full_sheet, 'save');
  if response ->> 'status' is distinct from 'saved' or response ->> 'revision' is distinct from '1' then
    raise exception 'Primeira revisão inválida: %', response;
  end if;
  response := public.antaroth_write_sheet('nyara', 0, operation, 1, full_sheet, 'save');
  if response ->> 'status' is distinct from 'replay' then raise exception 'O reenvio não foi idempotente'; end if;
  response := public.antaroth_write_sheet('nyara', 0, gen_random_uuid(), 1, full_sheet, 'save');
  if response ->> 'status' is distinct from 'conflict' then raise exception 'A revisão antiga foi aceita'; end if;

  begin
    perform public.antaroth_write_sheet('nyara', 1, gen_random_uuid(), 1, blank, 'save');
    raise exception 'A ficha vazia substituiu a ficha preenchida';
  exception when invalid_parameter_value then
    if sqlerrm <> 'EMPTY_SHEET_DOCUMENT' then raise; end if;
  end;

  for bad in select value from jsonb_array_elements(jsonb_build_array(
    full_sheet || '{"eblisVersion":1}', full_sheet #- '{attributes,FOR}',
    jsonb_set(full_sheet, '{resources,life}', '1.5'), jsonb_set(full_sheet, '{overrides,lifeMax}', '0'),
    full_sheet || '{"entries":[{"id":"x","kind":"item","name":"Teste","description":"","uses":3,"maximum":2}]}',
    full_sheet || '{"entries":[{"id":"x","kind":"item","name":"Teste","description":""},{"id":"x","kind":"item","name":"Teste","description":""}]}',
    full_sheet || '{"skills":{"reflexos":{"attribute":"FOR","trained":"sim"}}}'
  )) loop
    begin
      perform public.antaroth_write_sheet('nyara', 1, gen_random_uuid(), 1, bad, 'save');
      raise exception 'A RPC aceitou um documento inválido';
    exception when invalid_parameter_value then
      if sqlerrm <> 'INVALID_SHEET_DOCUMENT' then raise; end if;
    end;
  end loop;

  if (select count(*) from public.antaroth_sheet_versions where character_id = 'nyara') <> 1
    or (select document from public.antaroth_sheets where character_id = 'nyara') is distinct from full_sheet then
    raise exception 'Uma operação recusada alterou documentos ou histórico';
  end if;
end;
$$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000011","is_anonymous":false}', true);
do $$
begin
  if exists (select 1 from public.antaroth_sheet_versions where character_id = 'nyara')
    or exists (select 1 from public.antaroth_sheets where character_id = 'nyara') then
    raise exception 'Ficha ou versões ficaram visíveis ao titular de outro personagem';
  end if;
end;
$$;
rollback;
