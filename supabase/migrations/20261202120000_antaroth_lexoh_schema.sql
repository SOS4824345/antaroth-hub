begin;

-- Preserva os validadores anteriores e amplia somente o contrato de documentos.
alter function antaroth_private.validate_document(text, integer, jsonb) rename to validate_prior_character_document;
alter function antaroth_private.has_sheet_content(jsonb) rename to has_prior_character_content;

create function antaroth_private.validate_document(p_character_id text, p_schema_version integer, p_document jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  mist jsonb := p_document -> 'mist';
begin
  if p_character_id is distinct from 'lexoh' then
    perform antaroth_private.validate_prior_character_document(p_character_id, p_schema_version, p_document);
    return;
  end if;
  if p_schema_version is distinct from 1 then
    raise exception using errcode = '22023', message = 'UNSUPPORTED_SHEET_SCHEMA';
  end if;
  if jsonb_typeof(p_document) is distinct from 'object'
      or p_document -> 'lexohVersion' is distinct from '1'::jsonb
      or p_document ?| array['eblisVersion', 'nyaraVersion']
      or jsonb_typeof(mist) is distinct from 'object'
      or jsonb_typeof(mist -> 'uses') is distinct from 'object'
      or jsonb_typeof(mist -> 'reactionUsed') is distinct from 'boolean'
      or jsonb_typeof(p_document -> 'vigorByLevel') is distinct from 'object'
      or coalesce(p_document ->> 'dodgeMode', '') not in ('class', 'general')
      or not coalesce(jsonb_typeof(p_document -> 'opportunityDice') = 'null'
        or p_document ->> 'opportunityDice' in ('1d8', '2d6', '2d8'), false) then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_DOCUMENT';
  end if;

  -- O formato comum contém as mesmas perícias, recursos básicos e registros.
  -- Preservamos os campos próprios na validação recursiva de tamanho e profundidade.
  perform antaroth_private.validate_prior_character_document('nyara', p_schema_version,
    p_document || '{"nyaraVersion":1}'::jsonb);

  if exists (
    select 1 from unnest(array['balance','maximum','sentinels','spentTurn']) as field(name)
    where case jsonb_typeof(mist -> field.name)
      when 'null' then field.name = 'spentTurn'
      when 'number' then (mist ->> field.name)::numeric not between 0 and 9007199254740991
        or (mist ->> field.name)::numeric <> trunc((mist ->> field.name)::numeric)
      else true end
  ) or exists (
    select 1 from jsonb_each(mist -> 'uses')
    where case jsonb_typeof(value)
      when 'number' then value::text::numeric not between 0 and 9007199254740991
        or value::text::numeric <> trunc(value::text::numeric)
      else true end
  ) or exists (
    select 1 from jsonb_each(p_document -> 'vigorByLevel')
    where case jsonb_typeof(value)
      when 'number' then abs(value::text::numeric) > 9007199254740991
        or value::text::numeric <> trunc(value::text::numeric)
      else true end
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
begin
  if p_document -> 'lexohVersion' = '1'::jsonb and not p_document ?| array['eblisVersion','nyaraVersion'] then
    return antaroth_private.has_prior_character_content(p_document)
      or exists (
        select 1 from unnest(array['balance','maximum','sentinels']) as field(name)
        where jsonb_typeof(p_document -> 'mist' -> field.name) = 'number'
      )
      or p_document #> '{mist,spentTurn}' <> '0'::jsonb
      or p_document #> '{mist,reactionUsed}' = 'true'::jsonb
      or p_document #> '{mist,uses}' <> '{}'::jsonb
      or p_document -> 'vigorByLevel' <> '{}'::jsonb
      or p_document ->> 'dodgeMode' <> 'class'
      or jsonb_typeof(p_document -> 'opportunityDice') = 'string';
  end if;
  return antaroth_private.has_prior_character_content(p_document);
end;
$$;

revoke all on function antaroth_private.validate_document(text, integer, jsonb),
  antaroth_private.has_sheet_content(jsonb) from public, anon, authenticated, service_role;
grant execute on function antaroth_private.validate_document(text, integer, jsonb),
  antaroth_private.has_sheet_content(jsonb) to antaroth_sync_writer;

commit;
