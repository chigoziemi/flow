-- ============ Phase 13: Docs (step 1: documents with live co-editing) ============
-- A doc's content is a Yjs document. Edits travel between open copies over a private
-- Realtime channel ("doc:<id>") and are also saved, one row per edit, in doc_updates.
-- Now and then a client merges those rows into docs.state (see compact_doc).

-- ---------- Docs ----------
create table public.docs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  icon text check (icon is null or char_length(icon) <= 16),
  position double precision not null default 0,
  -- Private docs: only their creator, and the workspace's owners and admins.
  private boolean not null default false,
  -- Merged Yjs state (Y.encodeStateAsUpdate), and its plain text for search and previews.
  state bytea,
  content_text text not null default '' check (char_length(content_text) <= 200000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id) on delete set null
);
create index docs_workspace_idx on public.docs(workspace_id);
create index docs_created_by_idx on public.docs(created_by);
create index docs_deleted_by_idx on public.docs(deleted_by);

create trigger docs_touch before update on public.docs
  for each row execute function private.touch_updated_at();

-- 'edit', 'view' or null.
create or replace function private.user_doc_access(p_user uuid, p_doc uuid)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  v_doc public.docs;
  v_role public.workspace_role;
begin
  if p_user is null then return null; end if;
  select * into v_doc from public.docs where id = p_doc;
  if not found or v_doc.deleted_at is not null then return null; end if;
  select role into v_role from public.workspace_members where workspace_id = v_doc.workspace_id and user_id = p_user;
  if v_role is null then return null; end if;
  if v_doc.private and v_role not in ('owner', 'admin') and v_doc.created_by is distinct from p_user then
    return null;
  end if;
  if v_role = 'viewer' then return 'view'; end if;
  return 'edit';
end;
$$;

create or replace function private.can_access_doc(d uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.user_doc_access((select auth.uid()), d) is not null; $$;

create or replace function private.can_edit_doc(d uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.user_doc_access((select auth.uid()), d) = 'edit'; $$;

-- "doc:<uuid>" → uuid, else null. (Not via private.is_uuid: signed-in users can't run that,
-- and these run inside their Realtime and Storage policies.)
create or replace function private.doc_of_topic(p_topic text)
returns uuid language sql immutable set search_path = ''
as $$
  select case when p_topic ~ '^doc:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then substr(p_topic, 5)::uuid end;
$$;

revoke execute on function private.user_doc_access(uuid, uuid), private.can_access_doc(uuid),
  private.can_edit_doc(uuid), private.doc_of_topic(text) from public, anon;
grant execute on function private.user_doc_access(uuid, uuid), private.can_access_doc(uuid),
  private.can_edit_doc(uuid), private.doc_of_topic(text) to authenticated, service_role;

alter table public.docs enable row level security;

-- Written against the row's own columns (a policy that looks the row up again by id
-- breaks insert … returning).
create policy "docs: read" on public.docs for select to authenticated
  using (
    deleted_at is null
    and private.is_workspace_member(workspace_id)
    and (not private or created_by = (select auth.uid())
         or private.has_workspace_role(workspace_id, array['owner', 'admin']::public.workspace_role[]))
  );
create policy "docs: members add" on public.docs for insert to authenticated
  with check (
    private.has_workspace_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])
    and created_by = (select auth.uid())
    and deleted_at is null
    and state is null
  );
create policy "docs: editors change" on public.docs for update to authenticated
  using (
    deleted_at is null
    and private.has_workspace_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])
    and (not private or created_by = (select auth.uid())
         or private.has_workspace_role(workspace_id, array['owner', 'admin']::public.workspace_role[]))
  )
  with check (private.has_workspace_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[]));

-- Content, privacy and deletion go through the functions below.
grant select (id, workspace_id, title, icon, position, private, content_text, created_by, created_at, updated_at)
  on public.docs to authenticated;
grant insert (workspace_id, title, icon, position, private) on public.docs to authenticated;
grant update (title, icon, position) on public.docs to authenticated;
revoke all on public.docs from anon;

-- ---------- Saved edits ----------
create table public.doc_updates (
  id bigint generated always as identity primary key,
  doc_id uuid not null references public.docs(id) on delete cascade,
  data bytea not null check (octet_length(data) <= 1048576),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index doc_updates_doc_idx on public.doc_updates(doc_id, id);
create index doc_updates_created_by_idx on public.doc_updates(created_by);
alter table public.doc_updates enable row level security;
-- No direct access: load_doc, push_doc_update and compact_doc check access themselves.
revoke all on public.doc_updates from anon, authenticated;

/** The doc's merged state and every edit saved since, base64-encoded. */
create or replace function public.load_doc(p_doc uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_access text := private.user_doc_access((select auth.uid()), p_doc);
begin
  if v_access is null then raise exception 'not_found'; end if;
  return jsonb_build_object(
    'access', v_access,
    'state', (select encode(state, 'base64') from public.docs where id = p_doc),
    'updates', coalesce((
      select jsonb_agg(jsonb_build_array(u.id, encode(u.data, 'base64')) order by u.id)
      from public.doc_updates u where u.doc_id = p_doc), '[]'::jsonb)
  );
end;
$$;

/** Saves one edit (a Yjs update, base64). Returns its id. */
create or replace function public.push_doc_update(p_doc uuid, p_data text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  if not private.can_edit_doc(p_doc) then raise exception 'not_allowed'; end if;
  insert into public.doc_updates (doc_id, data, created_by)
  values (p_doc, decode(p_data, 'base64'), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

/**
 * Replaces the doc's merged state with one that already holds the edits p_ids, and
 * drops those rows. Rows are named one by one, never "up to an id", so an edit saved
 * while the client was merging is never lost.
 */
create or replace function public.compact_doc(p_doc uuid, p_state text, p_ids bigint[], p_text text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_edit_doc(p_doc) then raise exception 'not_allowed'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 5000 then raise exception 'too_many'; end if;
  update public.docs
  set state = decode(p_state, 'base64'), content_text = left(coalesce(p_text, ''), 200000)
  where id = p_doc;
  delete from public.doc_updates where doc_id = p_doc and id = any(p_ids);
end;
$$;

/** Owners, admins and the doc's creator can make it private (or not). */
create or replace function public.set_doc_private(p_doc uuid, p_private boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_doc public.docs;
begin
  select * into v_doc from public.docs where id = p_doc and deleted_at is null;
  if not found or not private.can_edit_doc(p_doc) then raise exception 'not_found'; end if;
  if v_doc.created_by is distinct from (select auth.uid())
     and not private.has_workspace_role(v_doc.workspace_id, array['owner', 'admin']::public.workspace_role[]) then
    raise exception 'not_allowed';
  end if;
  update public.docs set private = p_private where id = p_doc;
end;
$$;

revoke execute on function public.load_doc(uuid), public.push_doc_update(uuid, text),
  public.compact_doc(uuid, text, bigint[], text), public.set_doc_private(uuid, boolean) from public, anon;
grant execute on function public.load_doc(uuid), public.push_doc_update(uuid, text),
  public.compact_doc(uuid, text, bigint[], text), public.set_doc_private(uuid, boolean) to authenticated;

-- ---------- Realtime: private channel per doc ----------
-- Anyone who can open the doc listens and shows up in presence; only editors broadcast edits.
create policy "docs: listen on doc channels" on realtime.messages for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and private.can_access_doc(private.doc_of_topic((select realtime.topic())))
  );
create policy "docs: talk on doc channels" on realtime.messages for insert to authenticated
  with check (
    (realtime.messages.extension = 'presence'
      and private.can_access_doc(private.doc_of_topic((select realtime.topic()))))
    or (realtime.messages.extension = 'broadcast'
      and private.can_edit_doc(private.doc_of_topic((select realtime.topic()))))
  );

-- ---------- Files (images in docs) ----------
-- Objects live at <doc id>/<random>-<file name>.
insert into storage.buckets (id, name, public, file_size_limit)
values ('doc-files', 'doc-files', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;

create or replace function private.doc_of_path(p_name text)
returns uuid language sql immutable set search_path = ''
as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then split_part(p_name, '/', 1)::uuid end;
$$;
revoke execute on function private.doc_of_path(text) from public, anon;
grant execute on function private.doc_of_path(text) to authenticated, service_role;

create policy "doc files: readers read" on storage.objects for select to authenticated
  using (bucket_id = 'doc-files' and private.can_access_doc(private.doc_of_path(name)));
create policy "doc files: editors upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'doc-files' and private.can_edit_doc(private.doc_of_path(name)));
create policy "doc files: editors delete" on storage.objects for delete to authenticated
  using (bucket_id = 'doc-files' and private.can_edit_doc(private.doc_of_path(name)));

-- ---------- Trash: docs too ----------
alter table public.trash alter column board_id drop not null;
alter table public.trash add column doc_id uuid references public.docs(id) on delete cascade;
create index trash_doc_idx on public.trash(doc_id);
alter table public.trash drop constraint trash_kind_check;
alter table public.trash add constraint trash_kind_check check (kind in ('item', 'group', 'board', 'doc'));
alter table public.trash add constraint trash_subject_check check (
  case when kind = 'doc' then doc_id is not null else board_id is not null end
);

create or replace function private.can_see_trash(t public.trash)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case
    when t.kind in ('board', 'doc') then
      t.deleted_by = (select auth.uid())
      or private.has_workspace_role(t.workspace_id, array['owner', 'admin']::public.workspace_role[])
    else private.can_access_board(t.board_id)
  end;
$$;

create or replace function private.can_restore_trash(t public.trash)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case
    when t.kind in ('board', 'doc') then
      (t.deleted_by = (select auth.uid()) and private.is_workspace_member(t.workspace_id)
        and not private.has_workspace_role(t.workspace_id, array['viewer']::public.workspace_role[]))
      or private.has_workspace_role(t.workspace_id, array['owner', 'admin']::public.workspace_role[])
    else private.can_edit_board(t.board_id)
  end;
$$;

/** Moves a doc to the trash (anyone who can edit it). Returns the trash entry's id. */
create or replace function public.trash_doc(p_doc uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_doc public.docs;
  v_id uuid;
begin
  select * into v_doc from public.docs where id = p_doc and deleted_at is null;
  if not found then raise exception 'not_found'; end if;
  if not private.can_edit_doc(p_doc) then raise exception 'not_allowed'; end if;
  update public.docs set deleted_at = now(), deleted_by = (select auth.uid()) where id = p_doc;
  insert into public.trash (workspace_id, doc_id, kind, name, deleted_by)
  values (v_doc.workspace_id, p_doc, 'doc', coalesce(nullif(v_doc.title, ''), 'Untitled doc'), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.trash_doc(uuid) from public, anon;
grant execute on function public.trash_doc(uuid) to authenticated;

-- Returns the board an entry belongs to (null for a doc).
create or replace function public.restore_trash(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.trash;
  v_group uuid;
begin
  select * into t from public.trash where id = p_id;
  if not found then
    raise exception 'not_found';
  end if;
  if not private.can_restore_trash(t) then
    raise exception 'not_allowed';
  end if;

  if t.kind = 'doc' then
    update public.docs set deleted_at = null, deleted_by = null where id = t.doc_id;
  elsif t.kind = 'board' then
    update public.boards set deleted_at = null, deleted_by = null where id = t.board_id;
  elsif t.kind = 'group' then
    update public.groups set deleted_at = null where id = t.group_id;
    update public.items set deleted_at = null where id = any(t.item_ids);
  else
    -- Items whose group has since been trashed go to the board's first group;
    -- subitems whose parent has been trashed become items in their own right.
    select id into v_group from public.groups
    where board_id = t.board_id and deleted_at is null order by position limit 1;
    update public.items i set parent_id = null
    where i.id = any(t.item_ids) and i.parent_id is not null and not (i.parent_id = any(t.item_ids))
      and exists (select 1 from public.items p where p.id = i.parent_id and p.deleted_at is not null);
    update public.items i set group_id = v_group
    where i.id = any(t.item_ids) and i.parent_id is null
      and exists (select 1 from public.groups g where g.id = i.group_id and g.deleted_at is not null);
    update public.items set deleted_at = null where id = any(t.item_ids);
  end if;
  delete from public.trash where id = p_id;
  return t.board_id;
end;
$$;

-- Returns storage paths to remove: board files as "<path>", doc files as "doc-files:<path>".
create or replace function private.purge(t public.trash)
returns text[] language plpgsql security definer set search_path = ''
as $$
declare
  v_paths text[];
begin
  if t.kind = 'doc' then
    select coalesce(array_agg('doc-files:' || o.name), '{}') into v_paths
    from storage.objects o where o.bucket_id = 'doc-files' and private.doc_of_path(o.name) = t.doc_id;
    delete from public.docs where id = t.doc_id;  -- cascades to the trash entry
  elsif t.kind = 'board' then
    v_paths := private.item_file_paths(t.board_id, null);
    delete from public.boards where id = t.board_id;
  else
    v_paths := private.item_file_paths(t.board_id, t.item_ids);
    delete from public.items where id = any(t.item_ids) and deleted_at is not null;
    if t.kind = 'group' then
      delete from public.groups where id = t.group_id and deleted_at is not null;
    end if;
    delete from public.trash where id = t.id;
  end if;
  return v_paths;
end;
$$;
