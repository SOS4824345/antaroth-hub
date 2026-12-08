begin;

create table antaroth_private.comms_messages (
  id uuid primary key,
  sender_id uuid not null,
  kind text not null check (kind in ('general', 'individual', 'reminder')),
  body text not null check (char_length(body) between 1 and 360 and body ~ '[^[:space:]]'),
  recipient text references public.antaroth_sheets(character_id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  pinned boolean not null default false,
  unique (id, sender_id),
  check ((kind <> 'general' or recipient is null) and (kind <> 'individual' or recipient is not null))
);

-- A confirmação de leitura é separada do documento da ficha. A audiência é
-- imutável e identifica simultaneamente a conta original e o personagem.
create table antaroth_private.comms_receipts (
  message_id uuid not null,
  sender_id uuid not null,
  character_id text not null references public.antaroth_sheets(character_id) on delete restrict,
  recipient_id uuid not null,
  read_at timestamptz,
  primary key (message_id, character_id),
  foreign key (message_id, sender_id) references antaroth_private.comms_messages(id, sender_id)
);

alter table antaroth_private.comms_messages enable row level security;
alter table antaroth_private.comms_receipts enable row level security;
revoke all on antaroth_private.comms_messages, antaroth_private.comms_receipts
from public, anon, authenticated, service_role;
create index comms_messages_sender on antaroth_private.comms_messages
  (sender_id, pinned desc, created_at desc, id);
create index comms_receipts_recipient on antaroth_private.comms_receipts
  (recipient_id, character_id, message_id);

create role antaroth_comms_agent nologin noinherit nobypassrls;
grant usage on schema public, antaroth_private to antaroth_comms_agent;
grant execute on function antaroth_private.observatory_actor() to antaroth_comms_agent;

-- O token já foi validado pelo gateway. Consultar sua própria linha de sessão
-- impede o uso do JWT ainda não expirado depois de um logout confirmado.
create function antaroth_private.comms_session_actor()
returns uuid language sql stable security definer set search_path = ''
begin atomic
  select session.user_id
  from auth.sessions as session
  where session.user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') = 'false'
    and session.id = case
      when (select auth.jwt()) ->> 'session_id'
        ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then ((select auth.jwt()) ->> 'session_id')::uuid
    end
    and (session.not_after is null or session.not_after > statement_timestamp());
end;
revoke all on function antaroth_private.comms_session_actor() from public, anon, authenticated, service_role;
grant execute on function antaroth_private.comms_session_actor() to antaroth_comms_agent;

grant select (reader_id, character_id) on antaroth_private.sheet_read_grants to antaroth_comms_agent;
create policy antaroth_comms_observer_grants on antaroth_private.sheet_read_grants
for select to antaroth_comms_agent using (reader_id = (select antaroth_private.observatory_actor()));

-- Nenhuma coluna com conteúdo da ficha é concedida à comunicação.
grant select (character_id, owner_id, access_enabled) on public.antaroth_sheets to antaroth_comms_agent;
create policy antaroth_comms_sheet_audience on public.antaroth_sheets
for select to antaroth_comms_agent using (
  access_enabled and owner_id is not null and (
    owner_id = (select antaroth_private.comms_session_actor())
    or exists (
      select 1 from antaroth_private.sheet_read_grants as permission
      where permission.character_id = antaroth_sheets.character_id
    )
  )
);

grant select, insert on antaroth_private.comms_messages, antaroth_private.comms_receipts to antaroth_comms_agent;
grant update (pinned) on antaroth_private.comms_messages to antaroth_comms_agent;
grant update (read_at) on antaroth_private.comms_receipts to antaroth_comms_agent;

create policy comms_read_receipts on antaroth_private.comms_receipts for select to antaroth_comms_agent
using (
  sender_id = (select antaroth_private.observatory_actor())
  or (
    recipient_id = (select antaroth_private.comms_session_actor())
    and exists (
      select 1 from public.antaroth_sheets as sheet
      where sheet.character_id = comms_receipts.character_id and sheet.owner_id = comms_receipts.recipient_id
    )
  )
);
create policy comms_deliver_receipts on antaroth_private.comms_receipts for insert to antaroth_comms_agent
with check (
  sender_id = (select antaroth_private.observatory_actor()) and read_at is null
  and exists (
    select 1 from public.antaroth_sheets as sheet
    where sheet.character_id = comms_receipts.character_id and sheet.owner_id = comms_receipts.recipient_id
  )
);
create policy comms_acknowledge_receipts on antaroth_private.comms_receipts for update to antaroth_comms_agent
using (
  recipient_id = (select antaroth_private.comms_session_actor())
  and exists (
    select 1 from public.antaroth_sheets as sheet
    where sheet.character_id = comms_receipts.character_id and sheet.owner_id = comms_receipts.recipient_id
  )
)
with check (
  recipient_id = (select antaroth_private.comms_session_actor()) and read_at is not null
  and exists (
    select 1 from public.antaroth_sheets as sheet
    where sheet.character_id = comms_receipts.character_id and sheet.owner_id = comms_receipts.recipient_id
  )
);

create policy comms_read_messages on antaroth_private.comms_messages for select to antaroth_comms_agent
using (
  sender_id = (select antaroth_private.observatory_actor())
  or exists (
    select 1 from antaroth_private.comms_receipts as receipt
    where receipt.message_id = comms_messages.id
  )
);
create policy comms_publish_messages on antaroth_private.comms_messages for insert to antaroth_comms_agent
with check (sender_id = (select antaroth_private.observatory_actor()));
create policy comms_pin_messages on antaroth_private.comms_messages for update to antaroth_comms_agent
using (sender_id = (select antaroth_private.observatory_actor()))
with check (sender_id = (select antaroth_private.observatory_actor()));

create function antaroth_private.comms_sent_message(message antaroth_private.comms_messages)
returns jsonb language sql stable security invoker set search_path = ''
begin atomic
  select pg_catalog.jsonb_build_object(
    'id', message.id, 'kind', message.kind, 'body', message.body,
    'recipient', message.recipient, 'created_at', message.created_at, 'pinned', message.pinned,
    'receipts', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'character_id', receipt.character_id, 'read_at', receipt.read_at
      ) order by receipt.character_id)
      from antaroth_private.comms_receipts as receipt
      where receipt.message_id = message.id
    ), '[]'::jsonb)
  );
end;
revoke all on function antaroth_private.comms_sent_message(antaroth_private.comms_messages) from public, anon, authenticated, service_role;
grant execute on function antaroth_private.comms_sent_message(antaroth_private.comms_messages) to antaroth_comms_agent;

create function antaroth_private.comms_send(
  p_id uuid, p_kind text, p_body text, p_recipient text, p_expected_audience text[] default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := antaroth_private.observatory_actor();
  message antaroth_private.comms_messages;
  content text := pg_catalog.regexp_replace(p_body, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  created_id uuid;
  expected text[];
  delivered text[];
begin
  if actor is null then
    raise exception using errcode = '42501', message = 'COMMS_FORBIDDEN';
  end if;
  if p_id is null or p_kind is null or p_kind not in ('general', 'individual', 'reminder')
     or content is null or char_length(content) not between 1 and 360
     or (p_kind = 'individual' and p_recipient is null) or (p_kind = 'general' and p_recipient is not null) then
    raise exception using errcode = '22023', message = 'COMMS_INVALID_MESSAGE';
  end if;

  if p_recipient is null then
    if p_expected_audience is null or cardinality(p_expected_audience) = 0 then
      raise exception using errcode = '22023', message = 'COMMS_EXPECTED_AUDIENCE_REQUIRED';
    end if;
    select array_agg(target order by target) into expected from unnest(p_expected_audience) as target;
  end if;
  if p_recipient is not null and p_recipient not in ('eblis', 'nyara', 'lexoh', 'nacht', 'becky', 'luccis') then
    raise exception using errcode = '42501', message = 'COMMS_RECIPIENT_UNAVAILABLE';
  end if;

  insert into antaroth_private.comms_messages (id, sender_id, kind, body, recipient)
  values (p_id, actor, p_kind, content, p_recipient)
  on conflict (id) do nothing
  returning id into created_id;

  if created_id is not null then
    with delivery as (
      insert into antaroth_private.comms_receipts (message_id, sender_id, character_id, recipient_id)
      select p_id, actor, sheet.character_id, sheet.owner_id
      from public.antaroth_sheets as sheet
      where p_recipient is null or sheet.character_id = p_recipient
      returning character_id
    )
    select array_agg(character_id order by character_id) into delivered from delivery;
    if p_recipient is not null and delivered is null then
      raise exception using errcode = '42501', message = 'COMMS_RECIPIENT_UNAVAILABLE';
    end if;
  end if;

  select * into message from antaroth_private.comms_messages as sent
  where sent.id = p_id and sent.sender_id = actor;
  if not found or message.kind is distinct from p_kind or message.body is distinct from content
     or message.recipient is distinct from p_recipient then
    raise exception using errcode = '23505', message = 'COMMS_OPERATION_ID_REUSED';
  end if;
  if p_recipient is null then
    if created_id is null then
      select array_agg(receipt.character_id order by receipt.character_id) into delivered
      from antaroth_private.comms_receipts as receipt where receipt.message_id = p_id;
    end if;
    if delivered is distinct from expected then
      raise exception using errcode = '23505', message = 'COMMS_AUDIENCE_CHANGED';
    end if;
  end if;
  return antaroth_private.comms_sent_message(message);
end
$$;

create function antaroth_private.comms_audience()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if antaroth_private.observatory_actor() is null then
    raise exception using errcode = '42501', message = 'COMMS_FORBIDDEN';
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('character_id', sheet.character_id)
      order by sheet.character_id)
    from public.antaroth_sheets as sheet
  ), '[]'::jsonb);
end
$$;

create function antaroth_private.comms_history()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare actor uuid := antaroth_private.observatory_actor();
begin
  if actor is null then raise exception using errcode = '42501', message = 'COMMS_FORBIDDEN'; end if;
  return coalesce((
    select pg_catalog.jsonb_agg(antaroth_private.comms_sent_message(sent)
      order by sent.pinned desc, sent.created_at desc, sent.id)
    from antaroth_private.comms_messages as sent
    where sent.sender_id = actor
  ), '[]'::jsonb);
end
$$;

create function antaroth_private.comms_pin(p_id uuid, p_pinned boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := antaroth_private.observatory_actor();
  message antaroth_private.comms_messages;
begin
  if actor is null then raise exception using errcode = '42501', message = 'COMMS_FORBIDDEN'; end if;
  if p_pinned is null then raise exception using errcode = '22023', message = 'COMMS_INVALID_PIN'; end if;
  update antaroth_private.comms_messages as sent set pinned = p_pinned
  where sent.id = p_id and sent.sender_id = actor returning sent.* into message;
  if not found then raise exception using errcode = '42501', message = 'COMMS_FORBIDDEN'; end if;
  return antaroth_private.comms_sent_message(message);
end
$$;

create function antaroth_private.comms_inbox(p_character_id text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare actor uuid := antaroth_private.comms_session_actor();
begin
  if actor is null or not exists (
    select 1 from public.antaroth_sheets as sheet
    where sheet.character_id = p_character_id and sheet.owner_id = actor
  ) then raise exception using errcode = '42501', message = 'COMMS_FORBIDDEN'; end if;

  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', message.id, 'kind', message.kind, 'body', message.body,
      'recipient', message.recipient, 'created_at', message.created_at,
      'pinned', message.pinned, 'read_at', receipt.read_at
    ) order by message.pinned desc, message.created_at desc, message.id)
    from antaroth_private.comms_messages as message
    join antaroth_private.comms_receipts as receipt on receipt.message_id = message.id
    where receipt.character_id = p_character_id and receipt.recipient_id = actor
  ), '[]'::jsonb);
end
$$;

create function antaroth_private.comms_read(p_character_id text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := antaroth_private.comms_session_actor();
  confirmed timestamptz;
begin
  if actor is null then raise exception using errcode = '42501', message = 'COMMS_FORBIDDEN'; end if;
  update antaroth_private.comms_receipts as receipt
  set read_at = coalesce(receipt.read_at, statement_timestamp())
  where receipt.message_id = p_id and receipt.character_id = p_character_id and receipt.recipient_id = actor
  returning receipt.read_at into confirmed;
  if not found then raise exception using errcode = '42501', message = 'COMMS_FORBIDDEN'; end if;
  return pg_catalog.jsonb_build_object('id', p_id, 'read_at', confirmed);
end
$$;

grant antaroth_comms_agent to current_user;
grant create on schema antaroth_private to antaroth_comms_agent;
alter function antaroth_private.comms_send(uuid, text, text, text, text[]) owner to antaroth_comms_agent;
alter function antaroth_private.comms_audience() owner to antaroth_comms_agent;
alter function antaroth_private.comms_history() owner to antaroth_comms_agent;
alter function antaroth_private.comms_pin(uuid, boolean) owner to antaroth_comms_agent;
alter function antaroth_private.comms_inbox(text) owner to antaroth_comms_agent;
alter function antaroth_private.comms_read(text, uuid) owner to antaroth_comms_agent;
revoke create on schema antaroth_private from antaroth_comms_agent;
revoke antaroth_comms_agent from current_user;

revoke all on function antaroth_private.comms_send(uuid, text, text, text, text[]),
  antaroth_private.comms_audience(), antaroth_private.comms_history(), antaroth_private.comms_pin(uuid, boolean),
  antaroth_private.comms_inbox(text), antaroth_private.comms_read(text, uuid)
from public, anon, authenticated, service_role;
grant execute on function antaroth_private.comms_send(uuid, text, text, text, text[]),
  antaroth_private.comms_audience(), antaroth_private.comms_history(), antaroth_private.comms_pin(uuid, boolean),
  antaroth_private.comms_inbox(text), antaroth_private.comms_read(text, uuid)
to authenticated;

create function public.antaroth_comms_send(
  p_id uuid, p_kind text, p_body text, p_recipient text, p_expected_audience text[] default null
)
returns jsonb language sql security invoker set search_path = ''
begin atomic select antaroth_private.comms_send(p_id, p_kind, p_body, p_recipient, p_expected_audience); end;
create function public.antaroth_comms_audience()
returns jsonb language sql stable security invoker set search_path = ''
begin atomic select antaroth_private.comms_audience(); end;
create function public.antaroth_comms_history()
returns jsonb language sql stable security invoker set search_path = ''
begin atomic select antaroth_private.comms_history(); end;
create function public.antaroth_comms_pin(p_id uuid, p_pinned boolean)
returns jsonb language sql security invoker set search_path = ''
begin atomic select antaroth_private.comms_pin(p_id, p_pinned); end;
create function public.antaroth_comms_inbox(p_character_id text)
returns jsonb language sql stable security invoker set search_path = ''
begin atomic select antaroth_private.comms_inbox(p_character_id); end;
create function public.antaroth_comms_read(p_character_id text, p_id uuid)
returns jsonb language sql security invoker set search_path = ''
begin atomic select antaroth_private.comms_read(p_character_id, p_id); end;

revoke all on function public.antaroth_comms_send(uuid, text, text, text, text[]),
  public.antaroth_comms_audience(), public.antaroth_comms_history(), public.antaroth_comms_pin(uuid, boolean),
  public.antaroth_comms_inbox(text), public.antaroth_comms_read(text, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.antaroth_comms_send(uuid, text, text, text, text[]),
  public.antaroth_comms_audience(), public.antaroth_comms_history(), public.antaroth_comms_pin(uuid, boolean),
  public.antaroth_comms_inbox(text), public.antaroth_comms_read(text, uuid)
to authenticated;

commit;
