begin;

create function antaroth_private.validate_document(
  p_character_id text, p_schema_version integer, p_document jsonb
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_character_id is distinct from 'eblis' or p_schema_version is distinct from 1 then
    raise exception using errcode = '22023', message = 'UNSUPPORTED_SHEET_SCHEMA';
  end if;
  if jsonb_typeof(p_document) is distinct from 'object'
      or octet_length(p_document::text) > 524288
      or p_document -> 'eblisVersion' is distinct from '1'::jsonb then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_DOCUMENT';
  end if;
  if exists (
    with recursive nodes(value, key, depth) as (
      select p_document, null::text, 0
      union all
      select child.value, child.key, nodes.depth + 1
      from nodes
      cross join lateral (
        select entry.value, entry.key
        from jsonb_each(case jsonb_typeof(nodes.value)
          when 'object' then nodes.value else '{}'::jsonb end) as entry
        union all
        select item.value, null::text
        from jsonb_array_elements(case jsonb_typeof(nodes.value)
          when 'array' then nodes.value else '[]'::jsonb end) as item
      ) as child
      where nodes.depth < 33
    )
    select 1 from nodes
    where depth > 32 or key in ('__proto__', 'constructor', 'prototype')
      or case when jsonb_typeof(value) = 'number'
              then abs(value::text::numeric) > 1.7976931348623157e308::numeric
              else false end
  ) then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_DOCUMENT';
  end if;

  if exists (
    select 1 from unnest(array['identification', 'resources', 'attributes', 'vigorByLevel',
                            'skills', 'overrides', 'dogmas', 'death', 'rites']) as field(name)
    where jsonb_typeof(p_document -> field.name) is distinct from 'object'
  ) or jsonb_typeof(p_document -> 'entries') is distinct from 'array'
     or jsonb_typeof(p_document -> 'notes') is distinct from 'string'
     or jsonb_typeof(p_document -> 'conditions') is distinct from 'string'
     or coalesce(jsonb_typeof(p_document #> '{resources,life}'), '') not in ('number', 'null')
     or jsonb_typeof(p_document #> '{resources,level}') is distinct from 'number'
     or jsonb_typeof(p_document #> '{resources,corruption}') is distinct from 'number'
     or exists (
       select 1 from unnest(array['FOR', 'AGI', 'VIG', 'INT', 'SEN', 'CAR']) as field(name)
       where jsonb_typeof(p_document -> 'attributes' -> field.name) is distinct from 'number'
     ) then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_DOCUMENT';
  end if;

  if (p_document #>> '{resources,level}')::numeric not between 1 and 15
     or exists (
       select 1 from unnest(array['level', 'life', 'corruption', 'FOR', 'AGI', 'VIG', 'INT', 'SEN', 'CAR']) as field(name)
       cross join lateral (select (
         case when field.name in ('level', 'life', 'corruption')
              then p_document -> 'resources' ->> field.name
              else p_document -> 'attributes' ->> field.name end
       )::numeric as value) as item
       where item.value <> trunc(item.value) or abs(item.value) > 9007199254740991
     )
     or exists (select 1 from jsonb_array_elements(p_document -> 'entries') as entry(value)
                where jsonb_typeof(entry.value) is distinct from 'object') then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_DOCUMENT';
  end if;
end;
$$;

-- Reconhece o modelo inicial pelo conteúdo efetivo, sem confiar em uma flag
-- do cliente. Campos desconhecidos continuam armazenáveis com uma ficha válida.
create function antaroth_private.has_sheet_content(p_document jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_document ->> 'notes' ~ '[^[:space:]]'
    or p_document ->> 'conditions' ~ '[^[:space:]]'
    or (p_document #>> '{resources,life}')::numeric > 0
    or p_document #> '{resources,level}' <> '1'::jsonb
    or p_document #> '{resources,corruption}' <> '0'::jsonb
    or exists (
      select 1 from jsonb_each(p_document -> 'attributes') as attribute(key, value)
      where attribute.key in ('FOR', 'AGI', 'VIG', 'INT', 'SEN', 'CAR')
        and attribute.value <> '0'::jsonb
    )
    or exists (
      select 1 from jsonb_each(p_document -> 'overrides') as item(key, value)
      where item.key in ('lifeMax', 'corruptionMax', 'defense', 'dodge', 'block', 'bp',
                         'speed', 'inventory', 'additionalSkills', 'resistance')
        and jsonb_typeof(item.value) = 'number'
    )
    or exists (
      select 1 from jsonb_each(p_document -> 'vigorByLevel') as item(key, value)
      where item.key ~ '^([1-9]|1[0-5])$' and jsonb_typeof(item.value) = 'number'
    )
    or exists (
      select 1 from jsonb_each(p_document -> 'skills') as skill(key, value)
      where skill.key in ('acuidade', 'adestramento', 'artes', 'atletismo', 'ciencias', 'crime',
        'enganacao', 'engenharia', 'furtividade', 'historia', 'intimidacao', 'intuicao',
        'investigacao', 'luta', 'linguagens', 'medicina', 'misticismo', 'percepcao', 'persuasao',
        'reflexos', 'poder', 'religiao', 'sobrevivencia', 'tenacidade')
      and ((skill.key not in ('poder', 'misticismo', 'persuasao') and skill.value -> 'trained' = 'true'::jsonb)
        or jsonb_typeof(skill.value -> 'override') = 'number'
        or (jsonb_typeof(skill.value -> 'modifier') = 'number' and skill.value -> 'modifier' <> '0'::jsonb))
    )
    or exists (
      select 1 from jsonb_each(p_document -> 'dogmas') as dogma(key, value)
      where dogma.key in ('sangue', 'dor', 'fome', 'sermao', 'martir', 'confissao', 'desejo',
        'odio', 'flagelo', 'cansaco', 'culpa', 'gula', 'ansiedade', 'sacrificio', 'punicao')
        and dogma.value -> 'known' = 'true'::jsonb
    )
    or exists (
      select 1 from jsonb_array_elements(p_document -> 'entries') as entry(value)
      cross join unnest(array['name', 'description', 'damage', 'range', 'resistance', 'duration', 'recharge']) as field(name)
      where jsonb_typeof(entry.value -> field.name) = 'string'
        and entry.value ->> field.name ~ '[^[:space:]]'
    ), false);
$$;

create function antaroth_private.write_sheet(
  p_character_id text, p_expected_revision bigint, p_operation_id uuid,
  p_schema_version integer, p_document jsonb, p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  current_revision bigint;
  next_revision bigint;
  committed_at timestamptz;
  previous public.antaroth_sheet_versions%rowtype;
begin
  if actor is null or coalesce(auth.jwt() ->> 'is_anonymous', 'false') = 'true' then
    raise exception using errcode = '42501', message = 'SHEET_ACCESS_DENIED';
  end if;
  -- Checagem sem bloqueio antes de processar o JSON e sem revelar versões.
  perform 1 from public.antaroth_sheets
  where character_id = p_character_id and access_enabled and owner_id = actor;
  if not found then
    raise exception using errcode = '42501', message = 'SHEET_ACCESS_DENIED';
  end if;
  if p_operation_id is null or p_expected_revision is null
      or p_expected_revision not between 0 and 9007199254740991
      or p_reason is null or p_reason not in ('save', 'migrate', 'import', 'restore', 'resolve') then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_OPERATION';
  end if;
  perform antaroth_private.validate_document(p_character_id, p_schema_version, p_document);
  if not antaroth_private.has_sheet_content(p_document) then
    raise exception using errcode = '22023', message = 'EMPTY_SHEET_DOCUMENT';
  end if;

  -- Serializa a emissão de revisões e revalida o vínculo após eventual espera.
  select sheet.revision into current_revision from public.antaroth_sheets as sheet
  where sheet.character_id = p_character_id and sheet.access_enabled and sheet.owner_id = actor
  for update;
  if not found then
    raise exception using errcode = '42501', message = 'SHEET_ACCESS_DENIED';
  end if;

  select * into previous from public.antaroth_sheet_versions
  where character_id = p_character_id and operation_id = p_operation_id;
  if found then
    if previous.actor_id is distinct from actor or previous.base_revision is distinct from p_expected_revision
        or previous.reason is distinct from p_reason or previous.schema_version is distinct from p_schema_version
        or previous.document is distinct from p_document then
      raise exception using errcode = '22023', message = 'OPERATION_ID_REUSED';
    end if;
    return jsonb_build_object('status', 'replay', 'revision', previous.revision,
      'current_revision', current_revision, 'updated_at', previous.created_at);
  end if;

  if current_revision <> p_expected_revision or (p_reason = 'migrate' and current_revision <> 0) then
    return jsonb_build_object('status', 'conflict', 'current_revision', current_revision);
  end if;
  if current_revision = 9007199254740991 then
    raise exception using errcode = '22023', message = 'REVISION_LIMIT_REACHED';
  end if;
  next_revision := current_revision + 1;
  committed_at := clock_timestamp();

  update public.antaroth_sheets set
    revision = next_revision, schema_version = p_schema_version, document = p_document, updated_at = committed_at
  where character_id = p_character_id and access_enabled and owner_id = actor;
  if not found then
    raise exception using errcode = '42501', message = 'SHEET_ACCESS_DENIED';
  end if;

  insert into public.antaroth_sheet_versions
    (character_id, revision, base_revision, operation_id, actor_id, reason, schema_version, document, created_at)
  values (p_character_id, next_revision, current_revision, p_operation_id, actor, p_reason,
    p_schema_version, p_document, committed_at);

  return jsonb_build_object('status', 'saved', 'revision', next_revision,
    'current_revision', next_revision, 'updated_at', committed_at);
end;
$$;

revoke all on function antaroth_private.validate_document(text, integer, jsonb),
  antaroth_private.has_sheet_content(jsonb),
  antaroth_private.write_sheet(text, bigint, uuid, integer, jsonb, text)
from public, anon, authenticated, service_role;

grant execute on function antaroth_private.validate_document(text, integer, jsonb),
  antaroth_private.has_sheet_content(jsonb) to antaroth_sync_writer;

grant usage on schema antaroth_private to authenticated;
grant execute on function antaroth_private.write_sheet(text, bigint, uuid, integer, jsonb, text)
to authenticated;

-- O papel escritor é o dono da função privada, mas não das tabelas. A RLS
-- continua aplicável ao executar com os privilégios dele.
grant antaroth_sync_writer to current_user;
grant create on schema antaroth_private to antaroth_sync_writer;
alter function antaroth_private.write_sheet(text, bigint, uuid, integer, jsonb, text)
  owner to antaroth_sync_writer;
revoke create on schema antaroth_private from antaroth_sync_writer;
revoke antaroth_sync_writer from current_user;

create function public.antaroth_write_sheet(
  p_character_id text, p_expected_revision bigint, p_operation_id uuid,
  p_schema_version integer, p_document jsonb, p_reason text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select antaroth_private.write_sheet(
    p_character_id, p_expected_revision, p_operation_id, p_schema_version, p_document, p_reason
  );
$$;

revoke all on function public.antaroth_write_sheet(text, bigint, uuid, integer, jsonb, text)
from public, anon, authenticated, service_role;
grant execute on function public.antaroth_write_sheet(text, bigint, uuid, integer, jsonb, text)
to authenticated;

commit;
