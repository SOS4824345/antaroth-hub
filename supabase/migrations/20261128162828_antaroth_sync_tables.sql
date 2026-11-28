begin;

create schema antaroth_private;
revoke all on schema antaroth_private from public, anon, authenticated, service_role;

create role antaroth_sync_writer nologin noinherit nobypassrls;
grant usage on schema public, auth, antaroth_private to antaroth_sync_writer;
grant execute on function auth.uid(), auth.jwt() to antaroth_sync_writer;

create table public.antaroth_sheets (
  character_id text primary key check (character_id in ('eblis', 'nacht', 'nyara', 'luccis', 'lexoh', 'becky')),
  owner_id uuid references auth.users(id) on delete restrict,
  access_enabled boolean not null default false,
  revision bigint not null default 0 check (revision between 0 and 9007199254740991),
  schema_version integer,
  document jsonb,
  updated_at timestamptz,
  check (not access_enabled or owner_id is not null),
  check (
    (revision = 0 and schema_version is null and document is null and updated_at is null)
    or
    (revision > 0 and schema_version is not null and schema_version > 0
      and document is not null and jsonb_typeof(document) = 'object' and updated_at is not null
      and owner_id is not null)
  )
);

create index antaroth_sheets_owner_idx on public.antaroth_sheets (owner_id);

insert into public.antaroth_sheets (character_id)
values ('eblis'), ('nacht'), ('nyara'), ('luccis'), ('lexoh'), ('becky');

create table public.antaroth_sheet_versions (
  character_id text not null references public.antaroth_sheets(character_id) on delete restrict,
  revision bigint not null check (revision between 1 and 9007199254740991),
  base_revision bigint not null check (base_revision = revision - 1),
  operation_id uuid not null,
  actor_id uuid not null,
  reason text not null check (reason in ('save', 'migrate', 'import', 'restore', 'resolve')),
  schema_version integer not null check (schema_version > 0),
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  created_at timestamptz not null,
  primary key (character_id, revision),
  unique (character_id, operation_id),
  check (reason <> 'migrate' or base_revision = 0)
);

create function antaroth_private.keep_populated_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.revision > 0 and new.owner_id is distinct from old.owner_id then
    raise exception using errcode = '23514', message = 'POPULATED_SHEET_OWNER_IMMUTABLE';
  end if;
  return new;
end;
$$;

revoke all on function antaroth_private.keep_populated_owner() from public, anon, authenticated, service_role;
create trigger antaroth_keep_populated_owner
before update of owner_id on public.antaroth_sheets
for each row execute function antaroth_private.keep_populated_owner();

alter table public.antaroth_sheets enable row level security;
alter table public.antaroth_sheet_versions enable row level security;

-- Exposição explícita da Data API. Clientes só leem; o papel interno só
-- atualiza o snapshot/revisão e acrescenta versões pela função de gravação.
revoke all on public.antaroth_sheets, public.antaroth_sheet_versions from public, anon, authenticated, service_role;
grant select on public.antaroth_sheets, public.antaroth_sheet_versions to authenticated, antaroth_sync_writer;
grant update (revision, schema_version, document, updated_at) on public.antaroth_sheets to antaroth_sync_writer;
grant insert on public.antaroth_sheet_versions to antaroth_sync_writer;

create policy antaroth_read_own_sheet
on public.antaroth_sheets for select to authenticated, antaroth_sync_writer
using (access_enabled and owner_id = (select auth.uid())
       and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true');

create policy antaroth_writer_updates_own_sheet
on public.antaroth_sheets for update to antaroth_sync_writer
using (access_enabled and owner_id = (select auth.uid())
       and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true')
with check (access_enabled and owner_id = (select auth.uid())
            and coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true');

-- A subconsulta usa a política de leitura da ficha e o índice da chave primária.
create policy antaroth_read_own_versions
on public.antaroth_sheet_versions for select to authenticated, antaroth_sync_writer
using (exists (
  select 1 from public.antaroth_sheets as sheet
  where sheet.character_id = antaroth_sheet_versions.character_id
));

create policy antaroth_writer_appends_own_versions
on public.antaroth_sheet_versions for insert to antaroth_sync_writer
with check (
  actor_id = (select auth.uid()) and exists (
    select 1 from public.antaroth_sheets as sheet
    where sheet.character_id = antaroth_sheet_versions.character_id
  )
);

commit;
