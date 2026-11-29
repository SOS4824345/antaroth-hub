begin;

-- Mantém o validador e o teste de conteúdo do Eblis com a implementação já publicada.
alter function antaroth_private.validate_document(text, integer, jsonb) rename to validate_eblis_document;
alter function antaroth_private.has_sheet_content(jsonb) rename to has_eblis_content;

create function antaroth_private.validate_document(p_character_id text, p_schema_version integer, p_document jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_character_id is distinct from 'nyara' then
    perform antaroth_private.validate_eblis_document(p_character_id, p_schema_version, p_document);
    return;
  end if;
  if p_schema_version is distinct from 1 then
    raise exception using errcode = '22023', message = 'UNSUPPORTED_SHEET_SCHEMA';
  end if;
  if jsonb_typeof(p_document) is distinct from 'object'
      or octet_length(p_document::text) > 524288
      or p_document -> 'nyaraVersion' is distinct from '1'::jsonb
      or p_document ? 'eblisVersion'
      or jsonb_typeof(p_document -> 'entries') is distinct from 'array'
      or jsonb_typeof(p_document -> 'notes') is distinct from 'string'
      or jsonb_typeof(p_document -> 'conditions') is distinct from 'string'
      or exists (
        select 1 from unnest(array['resources', 'attributes', 'overrides', 'skills']) as field(name)
        where jsonb_typeof(p_document -> field.name) is distinct from 'object'
      ) then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_DOCUMENT';
  end if;
  if exists (
    with recursive nodes(value, key, depth) as (
      select p_document, null::text, 0
      union all
      select child.value, child.key, nodes.depth + 1 from nodes
      cross join lateral (
        select entry.value, entry.key
        from jsonb_each(case jsonb_typeof(nodes.value) when 'object' then nodes.value else '{}'::jsonb end) as entry
        union all
        select item.value, null::text
        from jsonb_array_elements(case jsonb_typeof(nodes.value) when 'array' then nodes.value else '[]'::jsonb end) as item
      ) as child
      where nodes.depth < 33
    )
    select 1 from nodes
    where depth > 32 or key in ('__proto__', 'constructor', 'prototype')
      or case when jsonb_typeof(value) = 'number'
              then abs(value::text::numeric) > 1.7976931348623157e308::numeric else false end
  ) or exists (
    select 1 from (values
      ('attributes', array['FOR','AGI','VIG','INT','SEN','CAR']),
      ('resources', array['level','life','corruption']),
      ('overrides', array['lifeMax','corruptionMax','defense','dodge','block','bp','speed','inventory'])
    ) as group_fields(group_name, names)
    cross join lateral unnest(names) as field(name)
    cross join lateral (select p_document -> group_name -> field.name as value) as item
    where case jsonb_typeof(item.value)
      when 'null' then false
      when 'number' then (
        item.value::text::numeric <> trunc(item.value::text::numeric)
        or abs(item.value::text::numeric) > 9007199254740991
        or (group_name <> 'attributes' and item.value::text::numeric < 0)
        or (field.name = 'level' and item.value::text::numeric not between 1 and 15)
        or (field.name in ('lifeMax', 'corruptionMax') and item.value::text::numeric = 0)
      )
      else true end
  ) or exists (
    select 1 from jsonb_each(p_document -> 'skills') as skill(key, value)
    where key in ('acuidade', 'adestramento', 'artes', 'atletismo', 'ciencias', 'crime',
      'enganacao', 'engenharia', 'furtividade', 'historia', 'intimidacao', 'intuicao',
      'investigacao', 'luta', 'linguagens', 'medicina', 'misticismo', 'percepcao', 'persuasao',
      'reflexos', 'poder', 'religiao', 'sobrevivencia', 'tenacidade')
      and (jsonb_typeof(value) is distinct from 'object'
        or coalesce(value ->> 'attribute', '') not in ('FOR','AGI','VIG','INT','SEN','CAR')
        or jsonb_typeof(value -> 'trained') is distinct from 'boolean'
        or exists (
          select 1 from unnest(array['modifier','override']) as field(name)
          where case coalesce(jsonb_typeof(value -> field.name), 'null')
            when 'null' then false
            when 'number' then (value ->> field.name)::numeric <> trunc((value ->> field.name)::numeric)
              or abs((value ->> field.name)::numeric) > 9007199254740991
            else true end
        ))
  ) or exists (
    select 1 from jsonb_array_elements(p_document -> 'entries') as entry(value)
    where jsonb_typeof(value) is distinct from 'object'
      or coalesce(value ->> 'kind', '') not in ('item','ability','resource','affinity','tower')
      or jsonb_typeof(value -> 'id') is distinct from 'string' or value ->> 'id' = ''
      or jsonb_typeof(value -> 'name') is distinct from 'string' or value ->> 'name' !~ '[^[:space:]]'
      or jsonb_typeof(value -> 'description') is distinct from 'string'
      or exists (
        select 1 from unnest(array['quantity','spaces','uses','maximum']) as field(name)
        where case coalesce(jsonb_typeof(value -> field.name), 'null')
          when 'null' then false
          when 'number' then (value ->> field.name)::numeric <> trunc((value ->> field.name)::numeric)
            or (value ->> field.name)::numeric not between 0 and 9007199254740991
            or (field.name = 'quantity' and (value ->> field.name)::numeric = 0)
          else true end
      )
      or case when jsonb_typeof(value -> 'uses') = 'number' and jsonb_typeof(value -> 'maximum') = 'number'
           then (value ->> 'uses')::numeric > (value ->> 'maximum')::numeric else false end
  ) or exists (
    select 1 from jsonb_array_elements(p_document -> 'entries') as entry(value)
    group by value ->> 'id' having count(*) > 1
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
  if p_document -> 'eblisVersion' = '1'::jsonb then
    return antaroth_private.has_eblis_content(p_document);
  end if;
  return coalesce(
    p_document ->> 'notes' ~ '[^[:space:]]'
    or p_document ->> 'conditions' ~ '[^[:space:]]'
    or jsonb_array_length(p_document -> 'entries') > 0
    or exists (
      select 1 from (values
        ('attributes', array['FOR','AGI','VIG','INT','SEN','CAR']),
        ('resources', array['level','life','corruption']),
        ('overrides', array['lifeMax','corruptionMax','defense','dodge','block','bp','speed','inventory'])
      ) as group_fields(group_name, names)
      cross join lateral unnest(names) as field(name)
      where jsonb_typeof(p_document -> group_name -> field.name) = 'number'
    )
    or exists (
      select 1 from (values
        ('acuidade','SEN'), ('adestramento','SEN'), ('artes','CAR'), ('atletismo','FOR'),
        ('ciencias','INT'), ('crime','AGI'), ('enganacao','CAR'), ('engenharia','INT'),
        ('furtividade','AGI'), ('historia','INT'), ('intimidacao','CAR'), ('intuicao','SEN'),
        ('investigacao','INT'), ('luta','FOR'), ('linguagens','INT'), ('medicina','INT'),
        ('misticismo','INT'), ('percepcao','SEN'), ('persuasao','CAR'), ('reflexos','AGI'),
        ('poder','CAR'), ('religiao','INT'), ('sobrevivencia','SEN'), ('tenacidade','VIG')
      ) as skill(key, base_attribute)
      cross join lateral (select p_document -> 'skills' -> skill.key as value) as selected
      where selected.value -> 'trained' = 'true'::jsonb
        or selected.value ->> 'attribute' <> skill.base_attribute
        or jsonb_typeof(selected.value -> 'modifier') = 'number'
        or jsonb_typeof(selected.value -> 'override') = 'number'
    ), false);
end;
$$;

revoke all on function antaroth_private.validate_document(text, integer, jsonb),
  antaroth_private.has_sheet_content(jsonb) from public, anon, authenticated, service_role;
grant execute on function antaroth_private.validate_document(text, integer, jsonb),
  antaroth_private.has_sheet_content(jsonb) to antaroth_sync_writer;

commit;
