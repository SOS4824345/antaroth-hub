begin;

-- Autorizações de leitura são explícitas por ficha. A migração não insere
-- autorizações. Este esquema permanece fora dos esquemas expostos no PostgREST.
create table antaroth_private.sheet_read_grants (
  reader_id uuid not null references auth.users(id) on delete cascade,
  character_id text not null references public.antaroth_sheets(character_id) on delete restrict,
  granted_at timestamptz not null default statement_timestamp(),
  primary key (reader_id, character_id)
);

create index antaroth_sheet_read_grants_character_idx
on antaroth_private.sheet_read_grants (character_id);

revoke all on antaroth_private.sheet_read_grants from public, anon, authenticated, service_role;
grant select (reader_id, character_id) on antaroth_private.sheet_read_grants to authenticated;
alter table antaroth_private.sheet_read_grants enable row level security;

create policy antaroth_read_own_grants
on antaroth_private.sheet_read_grants for select to authenticated
using (reader_id = (select auth.uid())
       and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true');

create policy antaroth_authorized_observer_reads_sheet
on public.antaroth_sheets for select to authenticated
using (access_enabled and exists (
  select 1 from antaroth_private.sheet_read_grants as permission
  where permission.reader_id = (select auth.uid())
    and permission.character_id = antaroth_sheets.character_id
));

-- A política de leitura de versões usa a visibilidade da ficha. A política do
-- papel escritor continua baseada apenas na titularidade e no vínculo ativo.
create role antaroth_sync_admin nologin noinherit nobypassrls;
create role antaroth_transfer_writer nologin noinherit nobypassrls;
grant usage on schema antaroth_private to antaroth_sync_admin, antaroth_transfer_writer;
grant usage on schema public to antaroth_transfer_writer;

create table antaroth_private.sheet_transfers (
  transfer_id uuid primary key default gen_random_uuid(),
  character_id text not null references public.antaroth_sheets(character_id) on delete restrict,
  previous_owner_id uuid,
  new_owner_id uuid not null,
  previous_access_enabled boolean not null,
  new_access_enabled boolean not null,
  revision bigint not null,
  actor_db_login name not null,
  reason text not null,
  created_at timestamptz not null default statement_timestamp()
);

create index antaroth_sheet_transfers_character_idx
on antaroth_private.sheet_transfers (character_id, created_at);

revoke all on antaroth_private.sheet_transfers from public, anon, authenticated, service_role;
grant select on antaroth_private.sheet_transfers to antaroth_sync_admin;
grant insert on antaroth_private.sheet_transfers to antaroth_transfer_writer;
alter table antaroth_private.sheet_transfers enable row level security;

create policy antaroth_admin_reads_transfers
on antaroth_private.sheet_transfers for select to antaroth_sync_admin using (true);

create policy antaroth_writer_records_transfer
on antaroth_private.sheet_transfers for insert to antaroth_transfer_writer
with check (actor_db_login = session_user);

grant select (character_id, owner_id, access_enabled, revision),
      update (owner_id, access_enabled)
on public.antaroth_sheets to antaroth_transfer_writer;

create policy antaroth_transfer_writer_reads_target
on public.antaroth_sheets for select to antaroth_transfer_writer using (true);

create policy antaroth_transfer_writer_updates_target
on public.antaroth_sheets for update to antaroth_transfer_writer
using (true) with check (owner_id is not null);

create or replace function antaroth_private.keep_populated_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.owner_id is not null and new.owner_id is distinct from old.owner_id
      and current_user <> 'antaroth_transfer_writer' then
    raise exception using errcode = '23514', message = 'SHEET_OWNER_CHANGE_REQUIRES_TRANSFER';
  end if;
  return new;
end;
$$;

create function antaroth_private.transfer_sheet(
  p_character_id text, p_expected_owner_id uuid, p_new_owner_id uuid,
  p_access_enabled boolean, p_reason text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_owner uuid;
  previous_access boolean;
  current_revision bigint;
begin
  if p_new_owner_id is null or p_new_owner_id is not distinct from p_expected_owner_id
      or p_access_enabled is null or p_reason is null
      or p_reason !~ '[^[:space:]]' or char_length(p_reason) > 500 then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_TRANSFER';
  end if;

  -- A mesma linha é travada pela RPC de salvamento. Alterações feitas pelo
  -- antigo titular antes da transferência preservam suas revisões no histórico.
  select owner_id, access_enabled, revision into previous_owner, previous_access, current_revision
  from public.antaroth_sheets where character_id = p_character_id for update;
  if not found then
    raise exception using errcode = '22023', message = 'INVALID_SHEET_TRANSFER';
  end if;
  if previous_owner is distinct from p_expected_owner_id then
    raise exception using errcode = '40001', message = 'SHEET_TRANSFER_CONFLICT';
  end if;

  update public.antaroth_sheets
  set owner_id = p_new_owner_id, access_enabled = p_access_enabled
  where character_id = p_character_id;

  insert into antaroth_private.sheet_transfers
    (character_id, previous_owner_id, new_owner_id, previous_access_enabled,
     new_access_enabled, revision, actor_db_login, reason)
  values (p_character_id, previous_owner, p_new_owner_id, previous_access,
    p_access_enabled, current_revision, session_user, p_reason);

  return current_revision;
end;
$$;

revoke all on function antaroth_private.transfer_sheet(text, uuid, uuid, boolean, text)
from public, anon, authenticated, service_role;
grant execute on function antaroth_private.transfer_sheet(text, uuid, uuid, boolean, text)
to antaroth_sync_admin;

grant antaroth_transfer_writer to current_user;
grant create on schema antaroth_private to antaroth_transfer_writer;
alter function antaroth_private.transfer_sheet(text, uuid, uuid, boolean, text)
  owner to antaroth_transfer_writer;
revoke create on schema antaroth_private from antaroth_transfer_writer;
revoke antaroth_transfer_writer from current_user;

-- Nenhuma revisão é excluída automaticamente.
commit;
