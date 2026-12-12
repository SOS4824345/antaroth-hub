begin;

-- Luccis já tem linha reservada. Só ampliamos o contrato dos documentos.
alter function antaroth_private.validate_document(text, integer, jsonb) rename to validate_pre_luccis_document;
alter function antaroth_private.has_sheet_content(jsonb) rename to has_pre_luccis_content;

create function antaroth_private.validate_document(p_character_id text, p_schema_version integer, p_document jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  soul jsonb := p_document -> 'soul';
  elements constant text[] := array['Sombrio','Venenoso','Luminoso','Frio','Flamejante','Elétrico',
    'Psíquico','Contundente','Cortante','Perfurante','Químico','Balístico'];
begin
  if p_character_id is distinct from 'luccis' then
    perform antaroth_private.validate_pre_luccis_document(p_character_id, p_schema_version, p_document);
    return;
  end if;
  if p_schema_version is distinct from 1 then
    raise exception using errcode = '22023', message = 'UNSUPPORTED_SHEET_SCHEMA';
  end if;
  if jsonb_typeof(p_document) is distinct from 'object'
      or p_document -> 'luccisVersion' is distinct from '1'::jsonb
      or p_document ?| array['eblisVersion','nyaraVersion','lexohVersion']
      or jsonb_typeof(soul) is distinct from 'object'
      or jsonb_typeof(soul -> 'absorbed') is distinct from 'array'
      or jsonb_typeof(soul -> 'armor') is distinct from 'array'
      or jsonb_typeof(soul -> 'observations') is distinct from 'array'
      or jsonb_typeof(soul -> 'bond') is distinct from 'string'
      or jsonb_typeof(soul -> 'reactionUsed') is distinct from 'boolean'
      or jsonb_typeof(soul -> 'parryUsed') is distinct from 'boolean'
      or jsonb_typeof(soul -> 'powerUsed') is distinct from 'boolean'
      or jsonb_typeof(soul -> 'transcending') is distinct from 'boolean'
      or jsonb_typeof(p_document -> 'vigorByLevel') is distinct from 'object'
      or coalesce(p_document ->> 'dodgeMode', '') not in ('class','general') then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_DOCUMENT';
  end if;

  -- O validador comum também limita profundidade e tamanho e confere os campos compartilhados.
  perform antaroth_private.validate_pre_luccis_document('nyara', p_schema_version, p_document || '{"nyaraVersion":1}');
  if not coalesce(soul -> 'victoryUses' in ('0'::jsonb,'1'::jsonb,'2'::jsonb), false)
      or not coalesce(soul -> 'recorded' = 'null'::jsonb or
        (jsonb_typeof(soul -> 'recorded') = 'string' and soul ->> 'recorded' = any(elements)), false)
      or (case jsonb_typeof(p_document -> 'initialStrength')
        when 'null' then false
        when 'number' then abs((p_document ->> 'initialStrength')::numeric) > 9007199254740991
          or (p_document ->> 'initialStrength')::numeric <> trunc((p_document ->> 'initialStrength')::numeric)
        else true end)
      or exists (
        select 1 from unnest(array['balance','maximum']) as field(name)
        where case jsonb_typeof(soul -> field.name)
          when 'null' then false
          when 'number' then (soul ->> field.name)::numeric not between 0 and 9007199254740991
            or (soul ->> field.name)::numeric <> trunc((soul ->> field.name)::numeric)
          else true end
      ) or exists (
        select 1 from jsonb_each(p_document -> 'vigorByLevel')
        where key !~ '^([1-9]|1[0-5])$' or case jsonb_typeof(value)
          when 'number' then abs(value::text::numeric) > 9007199254740991
            or value::text::numeric <> trunc(value::text::numeric)
          else true end
      ) or exists (
        select 1 from jsonb_array_elements(soul -> 'armor')
        where jsonb_typeof(value) <> 'string' or not (value #>> '{}' = any(elements))
      ) or exists (
        select 1 from jsonb_array_elements(soul -> 'armor') group by value having count(*) > 1
      ) or exists (
        select 1 from jsonb_array_elements(soul -> 'absorbed')
        where jsonb_typeof(value) <> 'object'
          or not coalesce(jsonb_typeof(value -> 'element') = 'string' and value ->> 'element' = any(elements), false)
          or case jsonb_typeof(value -> 'value')
            when 'number' then (value ->> 'value')::numeric not between 0 and 9007199254740991
              or (value ->> 'value')::numeric <> trunc((value ->> 'value')::numeric)
            else true end
      ) or exists (
        select 1 from jsonb_array_elements(soul -> 'observations')
        where jsonb_typeof(value) <> 'object'
          or coalesce(value ->> 'kind', '') not in ('soul','elements')
          or not coalesce(jsonb_typeof(value -> 'target') = 'string' and value ->> 'target' ~ '[^[:space:]]', false)
          or not coalesce(jsonb_typeof(value -> 'note') = 'string' and value ->> 'note' ~ '[^[:space:]]', false)
      ) then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_DOCUMENT';
  end if;
end;
$$;

create function antaroth_private.has_sheet_content(p_document jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  soul jsonb := p_document -> 'soul';
  manual_data jsonb := p_document;
begin
  if p_document -> 'luccisVersion' = '1'::jsonb and not p_document ?| array['eblisVersion','nyaraVersion','lexohVersion'] then
    if p_document #> '{resources,level}' = '2'::jsonb then
      manual_data := jsonb_set(p_document, '{resources,level}', 'null'::jsonb);
    end if;
    return antaroth_private.has_pre_luccis_content(manual_data)
      or p_document -> 'initialStrength' <> 'null'::jsonb
      or p_document -> 'vigorByLevel' <> '{}'::jsonb
      or p_document ->> 'dodgeMode' <> 'class'
      or soul <> '{"balance":null,"maximum":null,"reactionUsed":false,"parryUsed":false,"powerUsed":false,"victoryUses":0,
        "transcending":false,"recorded":null,"absorbed":[],"armor":[],"observations":[],"bond":""}'::jsonb;
  end if;
  return antaroth_private.has_pre_luccis_content(p_document);
end;
$$;

revoke all on function antaroth_private.validate_document(text, integer, jsonb),
  antaroth_private.has_sheet_content(jsonb) from public, anon, authenticated, service_role;
grant execute on function antaroth_private.validate_document(text, integer, jsonb),
  antaroth_private.has_sheet_content(jsonb) to antaroth_sync_writer;

commit;
