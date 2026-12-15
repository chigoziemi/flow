-- Phase 8: trash, archive, view-only access and private boards.
--
-- Access to a board is now one function, private.user_board_access(user, board),
-- which answers 'edit', 'view' or null:
--   * trashed boards are invisible to everyone;
--   * workspace members see every board that isn't private; private boards are
--     seen by owners, admins, the board's creator and the people added to it
--     (rows in board_guests, which now also holds members added to a private board);
--   * viewers, guests marked "can view", and everyone on an archived board can only view.
-- Trashed items and groups (deleted_at set) are hidden by row-level security, so
-- every existing query skips them without changes.

-- ---------- Columns ----------
alter table public.boards
  add column private boolean not null default false,
  add column archived_at timestamptz,
  add column deleted_at timestamptz,
  add column deleted_by uuid references auth.users(id) on delete set null;
alter table public.groups add column deleted_at timestamptz;
alter table public.items add column deleted_at timestamptz;
alter table public.board_guests add column can_edit boolean not null default true;

create index items_deleted_idx on public.items(board_id) where deleted_at is not null;

-- ---------- Access ----------
create or replace function private.user_board_access(p_user uuid, p_board uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_board public.boards;
  v_role public.workspace_role;
  v_guest public.board_guests;
  v_manager boolean;
begin
  if p_user is null then
    return null;
  end if;
  select * into v_board from public.boards where id = p_board;
  if not found or v_board.deleted_at is not null then
    return null;
  end if;
  select role into v_role from public.workspace_members where workspace_id = v_board.workspace_id and user_id = p_user;
  select * into v_guest from public.board_guests where board_id = p_board and user_id = p_user;

  if v_role is not null then
    v_manager := v_role in ('owner', 'admin') or coalesce(v_board.created_by = p_user, false);
    if v_board.private and not v_manager and v_guest.user_id is null then
      return null;
    end if;
    if v_board.archived_at is not null or v_role = 'viewer'
       or (v_board.private and not v_manager and not coalesce(v_guest.can_edit, false)) then
      return 'view';
    end if;
    return 'edit';
  end if;

  if v_guest.user_id is not null then
    if v_board.archived_at is not null or not v_guest.can_edit then
      return 'view';
    end if;
    return 'edit';
  end if;
  return null;
end;
$$;

create or replace function private.user_can_access_board(p_user uuid, p_board uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.user_board_access(p_user, p_board) is not null; $$;

create or replace function private.can_access_board(b uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.user_board_access((select auth.uid()), b) is not null; $$;

create or replace function private.can_edit_board(b uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.user_board_access((select auth.uid()), b) = 'edit'; $$;

-- Owners, admins and the board's creator manage a board (archive, privacy, trash it),
-- as long as they aren't viewers.
create or replace function private.can_manage_board(b uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.boards bo
    join public.workspace_members m on m.workspace_id = bo.workspace_id and m.user_id = (select auth.uid())
    where bo.id = b and (m.role in ('owner', 'admin') or (bo.created_by = m.user_id and m.role <> 'viewer'))
  );
$$;

-- ---------- Policies ----------
-- Boards: read with access; members (not viewers) create; editors update.
drop policy "boards: members all" on public.boards;
drop policy "boards: guests read" on public.boards;
drop policy "boards: guests edit" on public.boards;
create policy "boards: read with access" on public.boards for select to authenticated
  using (private.can_access_board(id));
create policy "boards: members create" on public.boards for insert to authenticated
  with check (
    private.has_workspace_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[])
    and created_by is not distinct from (select auth.uid())
  );
create policy "boards: editors update" on public.boards for update to authenticated
  using (private.can_edit_board(id))
  with check (private.can_edit_board(id) and workspace_id = private.board_workspace(id));
-- Boards are deleted for good only by purge_trash / purge_expired_trash.

-- Items and groups: trashed rows are hidden; writes need edit access.
do $$
declare
  t text;
begin
  foreach t in array array['items', 'groups'] loop
    execute format('drop policy %I on public.%I', t || ': board access', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (deleted_at is null and private.can_access_board(board_id))',
      t || ': read', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (private.can_edit_board(board_id))',
      t || ': editors add', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (deleted_at is null and private.can_edit_board(board_id)) with check (private.can_edit_board(board_id))',
      t || ': editors change', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (private.can_edit_board(board_id))',
      t || ': editors delete', t);
  end loop;
end $$;

-- Columns, dependencies, automations and forms: read with access, write with edit access.
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('board_columns', 'columns: board access', 'columns'),
      ('item_dependencies', 'dependencies: board access', 'dependencies'),
      ('automations', 'automations: board members manage', 'automations'),
      ('board_forms', 'forms: board members manage', 'forms')
    ) v(tbl, old_policy, label)
  loop
    execute format('drop policy %I on public.%I', r.old_policy, r.tbl);
    execute format('create policy %I on public.%I for select to authenticated using (private.can_access_board(board_id))',
      r.label || ': read', r.tbl);
    execute format('create policy %I on public.%I for insert to authenticated with check (private.can_edit_board(board_id))',
      r.label || ': editors add', r.tbl);
    execute format('create policy %I on public.%I for update to authenticated using (private.can_edit_board(board_id)) with check (private.can_edit_board(board_id))',
      r.label || ': editors change', r.tbl);
    execute format('create policy %I on public.%I for delete to authenticated using (private.can_edit_board(board_id))',
      r.label || ': editors delete', r.tbl);
  end loop;
end $$;

-- Dashboards: viewers read them but don't change them.
drop policy "dashboards: workspace members manage" on public.dashboards;
create policy "dashboards: members read" on public.dashboards for select to authenticated
  using (private.is_workspace_member(workspace_id));
create policy "dashboards: editors add" on public.dashboards for insert to authenticated
  with check (private.has_workspace_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[]));
create policy "dashboards: editors change" on public.dashboards for update to authenticated
  using (private.has_workspace_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[]))
  with check (private.has_workspace_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[]));
create policy "dashboards: editors delete" on public.dashboards for delete to authenticated
  using (private.has_workspace_role(workspace_id, array['owner', 'admin', 'member']::public.workspace_role[]));

-- Updates: viewers read but don't post.
drop policy "updates: board members post as themselves" on public.item_updates;
create policy "updates: editors post as themselves" on public.item_updates for insert to authenticated
  with check (author_id = (select auth.uid()) and private.can_edit_board(board_id));

-- Files: viewers can download but not upload or delete.
drop policy "board files: members upload" on storage.objects;
drop policy "board files: members delete" on storage.objects;
create policy "board files: editors upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'board-files' and private.can_edit_board(private.board_of_path(name)));
create policy "board files: editors delete" on storage.objects for delete to authenticated
  using (bucket_id = 'board-files' and private.can_edit_board(private.board_of_path(name)));

-- ---------- Trash ----------
create table public.trash (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade,
  kind text not null check (kind in ('item', 'group', 'board')),
  name text not null,
  -- Every item trashed in this step (subitems and a group's items included).
  item_ids uuid[] not null default '{}',
  group_id uuid references public.groups(id) on delete cascade,
  deleted_by uuid references auth.users(id) on delete set null,
  deleted_at timestamptz not null default now()
);
create index trash_workspace_idx on public.trash(workspace_id, deleted_at desc);
create index trash_board_idx on public.trash(board_id);
create index trash_deleted_at_idx on public.trash(deleted_at);
alter table public.trash enable row level security;
grant select on public.trash to authenticated;

-- Items and groups in the trash are visible to anyone who can open the board (so open
-- boards can drop them live); a trashed board only to the people who can restore it.
create or replace function private.can_see_trash(t public.trash)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case
    when t.kind = 'board' then
      t.deleted_by = (select auth.uid())
      or private.has_workspace_role(t.workspace_id, array['owner', 'admin']::public.workspace_role[])
    else private.can_access_board(t.board_id)
  end;
$$;

create or replace function private.can_restore_trash(t public.trash)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case
    when t.kind = 'board' then
      (t.deleted_by = (select auth.uid()) and private.is_workspace_member(t.workspace_id)
        and not private.has_workspace_role(t.workspace_id, array['viewer']::public.workspace_role[]))
      or private.has_workspace_role(t.workspace_id, array['owner', 'admin']::public.workspace_role[])
    else private.can_edit_board(t.board_id)
  end;
$$;

create policy "trash: read" on public.trash for select to authenticated using (private.can_see_trash(trash));

alter publication supabase_realtime add table public.trash;

/** Moves items (and their subitems) to the trash. Returns the trash entry's id. */
create or replace function public.trash_items(p_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_board uuid;
  v_ids uuid[];
  v_top int;
  v_name text;
  v_id uuid;
  v_now timestamptz := now();
begin
  select board_id into v_board from public.items where id = any(p_ids) and deleted_at is null limit 1;
  if v_board is null then
    raise exception 'not_found';
  end if;
  if not private.can_edit_board(v_board) then
    raise exception 'not_allowed';
  end if;
  select array_agg(id) into v_ids from public.items
  where board_id = v_board and deleted_at is null and (id = any(p_ids) or parent_id = any(p_ids));
  select count(*) into v_top from public.items where id = any(p_ids) and board_id = v_board and deleted_at is null;
  if v_top = 1 then
    select name into v_name from public.items where id = any(p_ids) and board_id = v_board and deleted_at is null;
  else
    v_name := v_top || ' items';
  end if;
  update public.items set deleted_at = v_now where id = any(v_ids);
  insert into public.trash (workspace_id, board_id, kind, name, item_ids, deleted_by, deleted_at)
  values (private.board_workspace(v_board), v_board, 'item', left(v_name, 255), v_ids, (select auth.uid()), v_now)
  returning id into v_id;
  return v_id;
end;
$$;

/** Moves a group and its items to the trash. A board keeps at least one group. */
create or replace function public.trash_group(p_group uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.groups;
  v_ids uuid[];
  v_id uuid;
  v_now timestamptz := now();
begin
  select * into v_group from public.groups where id = p_group and deleted_at is null;
  if not found then
    raise exception 'not_found';
  end if;
  if not private.can_edit_board(v_group.board_id) then
    raise exception 'not_allowed';
  end if;
  if not exists (select 1 from public.groups where board_id = v_group.board_id and id <> p_group and deleted_at is null) then
    raise exception 'last_group';
  end if;
  select coalesce(array_agg(id), '{}') into v_ids from public.items where group_id = p_group and deleted_at is null;
  update public.items set deleted_at = v_now where id = any(v_ids);
  update public.groups set deleted_at = v_now where id = p_group;
  insert into public.trash (workspace_id, board_id, kind, name, item_ids, group_id, deleted_by, deleted_at)
  values (private.board_workspace(v_group.board_id), v_group.board_id, 'group', v_group.title, v_ids, p_group,
          (select auth.uid()), v_now)
  returning id into v_id;
  return v_id;
end;
$$;

/** Moves a board to the trash. Owners, admins and the board's creator. */
create or replace function public.trash_board(p_board uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_board public.boards;
  v_id uuid;
  v_now timestamptz := now();
begin
  select * into v_board from public.boards where id = p_board and deleted_at is null;
  if not found then
    raise exception 'not_found';
  end if;
  if not private.can_manage_board(p_board) then
    raise exception 'not_allowed';
  end if;
  update public.boards set deleted_at = v_now, deleted_by = (select auth.uid()) where id = p_board;
  insert into public.trash (workspace_id, board_id, kind, name, deleted_by, deleted_at)
  values (v_board.workspace_id, p_board, 'board', v_board.name, (select auth.uid()), v_now)
  returning id into v_id;
  return v_id;
end;
$$;

/** Puts a trash entry back. Returns the board it belongs to. */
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

  if t.kind = 'board' then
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

-- Uploaded files of some items, as storage paths, so they can be removed with the rows.
create or replace function private.item_file_paths(p_board uuid, p_items uuid[])
returns text[] language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(f ->> 'path'), '{}')
  from public.items i
  join public.board_columns c on c.board_id = i.board_id and c.type = 'file'
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(i.data -> c.id::text) = 'array' then i.data -> c.id::text else '[]'::jsonb end) f
  where i.board_id = p_board and (p_items is null or i.id = any(p_items)) and f ->> 'path' is not null;
$$;

create or replace function private.purge(t public.trash)
returns text[] language plpgsql security definer set search_path = ''
as $$
declare
  v_paths text[];
begin
  if t.kind = 'board' then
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

/** Deletes a trash entry for good. Returns the storage paths of its files for the caller to remove. */
create or replace function public.purge_trash(p_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.trash;
begin
  select * into t from public.trash where id = p_id;
  if not found then
    raise exception 'not_found';
  end if;
  if not private.can_restore_trash(t) then
    raise exception 'not_allowed';
  end if;
  return private.purge(t);
end;
$$;

/** Daily clean-up (service role only): entries older than 30 days. */
create or replace function public.purge_expired_trash()
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.trash;
  v_paths text[] := '{}';
begin
  for t in select * from public.trash where deleted_at < now() - interval '30 days' order by deleted_at loop
    v_paths := v_paths || private.purge(t);
  end loop;
  return v_paths;
end;
$$;

-- ---------- Archive, privacy, roles ----------
create or replace function public.set_board_archived(p_board uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_board(p_board) then
    raise exception 'not_allowed';
  end if;
  update public.boards set archived_at = case when p_archived then coalesce(archived_at, now()) end
  where id = p_board and deleted_at is null;
end;
$$;

create or replace function public.set_board_private(p_board uuid, p_private boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_board(p_board) then
    raise exception 'not_allowed';
  end if;
  update public.boards set private = p_private where id = p_board and deleted_at is null;
end;
$$;

/** Owners and admins change a member's role (never the owner's, and never to owner). */
create or replace function public.set_member_role(p_workspace uuid, p_user uuid, p_role public.workspace_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_role not in ('admin', 'member', 'viewer') then
    raise exception 'invalid_role';
  end if;
  if not private.has_workspace_role(p_workspace, array['owner', 'admin']::public.workspace_role[]) then
    raise exception 'not_allowed';
  end if;
  update public.workspace_members set role = p_role
  where workspace_id = p_workspace and user_id = p_user and role <> 'owner';
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

/** Switches a guest (or someone added to a private board) between editing and viewing. */
create or replace function public.set_board_access(p_board uuid, p_user uuid, p_can_edit boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_manage_board(p_board) then
    raise exception 'not_allowed';
  end if;
  update public.board_guests set can_edit = p_can_edit where board_id = p_board and user_id = p_user;
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

-- Owners, admins and a private board's creator can take people off it.
drop policy "guests: admins remove, or leave" on public.board_guests;
create policy "guests: managers remove, or leave" on public.board_guests for delete to authenticated
  using (user_id = (select auth.uid()) or private.can_manage_board(board_id));

-- ---------- Functions that need to know about access, trash and archive ----------
-- board_people gains each person's access ('edit'/'view') and whether they were added
-- to the board itself; people who can't open a private board aren't listed.
drop function public.board_people(uuid);
create function public.board_people(p_board_id uuid)
returns table(id uuid, full_name text, email text, avatar_color text, role text, access text, added boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.full_name, p.email, p.avatar_color, r.role, private.user_board_access(p.id, p_board_id), r.added
  from (
    select m.user_id, m.role::text as role,
           exists (select 1 from public.board_guests g where g.board_id = p_board_id and g.user_id = m.user_id) as added
    from public.boards b
    join public.workspace_members m on m.workspace_id = b.workspace_id
    where b.id = p_board_id
    union all
    select g.user_id, 'guest', true
    from public.board_guests g
    where g.board_id = p_board_id
      and not exists (
        select 1 from public.boards b join public.workspace_members m on m.workspace_id = b.workspace_id
        where b.id = p_board_id and m.user_id = g.user_id
      )
  ) r
  join public.profiles p on p.id = r.user_id
  where private.can_access_board(p_board_id)
    and private.user_board_access(p.id, p_board_id) is not null;
$$;
revoke execute on function public.board_people(uuid) from public, anon;
grant execute on function public.board_people(uuid) to authenticated;

-- The digest leaves out notifications about boards the person can no longer open.
create or replace function public.digest_batch()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(u order by u ->> 'email'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'user_id', p.id,
      'email', p.email,
      'name', p.full_name,
      'total', count(*),
      'notifications', (jsonb_agg(jsonb_build_object(
        'id', n.id,
        'kind', n.kind,
        'message', n.message,
        'actor', coalesce(a.full_name, a.email),
        'board_id', n.board_id,
        'board', b.name,
        'item_id', n.item_id,
        'item', i.name,
        'workspace', w.name,
        'created_at', n.created_at
      ) order by n.created_at desc))
    ) as u
    from public.notifications n
    join public.profiles p on p.id = n.user_id
    left join public.profiles a on a.id = n.actor_id
    left join public.boards b on b.id = n.board_id
    left join public.items i on i.id = n.item_id
    left join public.workspaces w on w.id = n.workspace_id
    where n.read_at is null and n.emailed_at is null
      and n.created_at > now() - interval '7 days'
      and p.email_digest and p.email is not null
      and (n.board_id is null or private.user_can_access_board(p.id, n.board_id))
      and (i.id is null or i.deleted_at is null)
    group by p.id
  ) s;
$$;

-- Forms stop taking answers while their board is archived or in the trash.
create or replace function public.get_public_form(p_form_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', f.id,
    'title', coalesce(nullif(f.title, ''), b.name),
    'description', f.description,
    'name_label', f.name_label,
    'success_message', f.success_message,
    'fields', coalesce((
      select jsonb_agg(jsonb_build_object(
        'column_id', c.id,
        'label', coalesce(nullif(fld ->> 'label', ''), c.title),
        'required', coalesce((fld ->> 'required')::boolean, false),
        'type', c.type,
        'labels', case when c.type = 'status' then coalesce(c.settings -> 'labels', '[]'::jsonb) end,
        'unit', c.settings ->> 'unit'
      ) order by ord)
      from jsonb_array_elements(f.fields) with ordinality as e(fld, ord)
      join public.board_columns c
        on c.board_id = f.board_id
       and c.id::text = fld ->> 'column_id'
       and c.type in ('text', 'number', 'status', 'date', 'checkbox', 'timeline', 'email', 'link')
    ), '[]'::jsonb)
  )
  from public.board_forms f
  join public.boards b on b.id = f.board_id
  where f.id = p_form_id and f.enabled and b.deleted_at is null and b.archived_at is null;
$$;

create or replace function public.submit_form(p_form_id uuid, p_name text, p_answers jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form public.board_forms;
  v_name text := btrim(coalesce(p_name, ''));
  v_group uuid;
  v_data jsonb := '{}'::jsonb;
  v_fld jsonb;
  v_col public.board_columns;
  v_value jsonb;
  v_pos double precision;
begin
  select f.* into v_form from public.board_forms f
  join public.boards b on b.id = f.board_id
  where f.id = p_form_id and f.enabled and b.deleted_at is null and b.archived_at is null;
  if not found then
    raise exception 'form_closed' using errcode = 'P0001';
  end if;
  if (select count(*) from private.form_submissions s
      where s.form_id = p_form_id and s.created_at > now() - interval '1 minute') >= 20
     or (select count(*) from private.form_submissions s
      where s.form_id = p_form_id and s.created_at > now() - interval '1 hour') >= 300 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if v_name = '' then
    raise exception 'missing:name' using errcode = 'P0001';
  end if;
  if char_length(v_name) > 255 then
    raise exception 'too_long:name' using errcode = 'P0001';
  end if;
  if p_answers is not null and jsonb_typeof(p_answers) <> 'object' then
    raise exception 'invalid' using errcode = 'P0001';
  end if;

  for v_fld in select * from jsonb_array_elements(v_form.fields) loop
    select * into v_col from public.board_columns
    where board_id = v_form.board_id and id::text = v_fld ->> 'column_id'
      and type in ('text', 'number', 'status', 'date', 'checkbox', 'timeline', 'email', 'link');
    if not found then continue; end if;
    begin
      v_value := private.form_value(v_col.type, v_col.settings, p_answers -> (v_col.id::text));
    exception when others then
      raise exception '%:%', sqlerrm, v_col.id using errcode = 'P0001';
    end;
    if v_value is null then
      if coalesce((v_fld ->> 'required')::boolean, false) then
        raise exception 'missing:%', v_col.id using errcode = 'P0001';
      end if;
    else
      v_data := v_data || jsonb_build_object(v_col.id::text, v_value);
    end if;
  end loop;

  select g.id into v_group from public.groups g
  where g.board_id = v_form.board_id and g.id = v_form.group_id and g.deleted_at is null;
  if v_group is null then
    select g.id into v_group from public.groups g
    where g.board_id = v_form.board_id and g.deleted_at is null order by g.position limit 1;
  end if;
  if v_group is null then
    insert into public.groups (board_id, title, position) values (v_form.board_id, 'Form responses', 1)
    returning id into v_group;
  end if;

  select coalesce(max(position), 0) + 1 into v_pos from public.items where group_id = v_group;
  insert into public.items (board_id, group_id, name, position, data, created_by)
  values (v_form.board_id, v_group, v_name, v_pos, v_data, null);
  insert into private.form_submissions (form_id) values (p_form_id);
  delete from private.form_submissions where form_id = p_form_id and created_at < now() - interval '1 day';
end;
$$;

-- Date automations skip trashed items and boards that are archived or trashed.
create or replace function private.run_date_automations()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.automations;
  v_item uuid;
  v_today text := to_char(current_date, 'YYYY-MM-DD');
  v_col text;
begin
  for a in
    select au.* from public.automations au
    join public.boards b on b.id = au.board_id
    where au.enabled and au.trigger ->> 'type' = 'date_arrives' and b.deleted_at is null and b.archived_at is null
  loop
    v_col := a.trigger ->> 'column';
    for v_item in
      select id from public.items
      where board_id = a.board_id and deleted_at is null
        and (data ->> v_col = v_today or (jsonb_typeof(data -> v_col) = 'object' and data -> v_col ->> 'from' = v_today))
    loop
      begin
        perform private.apply_automation(a, v_item);
      exception when others then
        update public.automations set last_error = left(sqlerrm, 300) where id = a.id;
      end;
    end loop;
  end loop;
end;
$$;

-- "Move to group" never moves an item into a trashed group.
do $$
declare
  v_def text;
begin
  select pg_get_functiondef('private.apply_automation(public.automations, uuid)'::regprocedure) into v_def;
  if position('and board_id = v_item.board_id;' in v_def) = 0 then
    raise exception 'apply_automation changed; update this migration';
  end if;
  v_def := replace(v_def, 'and board_id = v_item.board_id;', 'and board_id = v_item.board_id and deleted_at is null;');
  execute v_def;
end $$;

-- Duplicating skips dependencies on items that aren't copied (trashed ones).
do $$
declare
  v_def text;
begin
  select pg_get_functiondef('public.duplicate_board(uuid, boolean)'::regprocedure) into v_def;
  if position('from public.item_dependencies d where d.board_id = p_board_id;' in v_def) = 0 then
    raise exception 'duplicate_board changed; update this migration';
  end if;
  v_def := replace(v_def, 'from public.item_dependencies d where d.board_id = p_board_id;',
    'from public.item_dependencies d where d.board_id = p_board_id and v_map ? d.item_id::text and v_map ? d.depends_on::text;');
  execute v_def;
end $$;

-- ---------- Grants ----------
revoke execute on function
  public.trash_items(uuid[]), public.trash_group(uuid), public.trash_board(uuid),
  public.restore_trash(uuid), public.purge_trash(uuid), public.purge_expired_trash(),
  public.set_board_archived(uuid, boolean), public.set_board_private(uuid, boolean),
  public.set_member_role(uuid, uuid, public.workspace_role), public.set_board_access(uuid, uuid, boolean)
from public, anon;
grant execute on function
  public.trash_items(uuid[]), public.trash_group(uuid), public.trash_board(uuid),
  public.restore_trash(uuid), public.purge_trash(uuid),
  public.set_board_archived(uuid, boolean), public.set_board_private(uuid, boolean),
  public.set_member_role(uuid, uuid, public.workspace_role), public.set_board_access(uuid, uuid, boolean)
to authenticated;
revoke execute on function public.purge_expired_trash() from authenticated;
grant execute on function public.purge_expired_trash() to service_role;
