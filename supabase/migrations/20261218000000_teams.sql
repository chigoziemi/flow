-- Phase 6: subitems, board guests, item dependencies and the daily email digest.

-- =====================================================================
-- Subitems: one level under an item, sharing the board's columns.
-- =====================================================================
alter table public.items add column parent_id uuid references public.items(id) on delete cascade;
create index items_parent_idx on public.items(parent_id) where parent_id is not null;

-- A subitem lives on its parent's board and in its parent's group, and has no subitems itself.
create or replace function private.check_subitem()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_parent public.items;
begin
  if new.parent_id is null then
    return new;
  end if;
  if new.parent_id = new.id then
    raise exception 'subitem_of_itself';
  end if;
  select * into v_parent from public.items where id = new.parent_id;
  if found then
    if v_parent.board_id <> new.board_id then
      raise exception 'subitem_other_board';
    end if;
    if v_parent.parent_id is not null then
      raise exception 'subitems_one_level';
    end if;
    new.group_id := v_parent.group_id;
  end if;
  if exists (select 1 from public.items c where c.parent_id = new.id) then
    raise exception 'subitems_one_level';
  end if;
  return new;
end;
$$;
create trigger items_check_subitem
  before insert or update of parent_id, group_id on public.items
  for each row execute function private.check_subitem();

-- Subitems follow their parent to another group.
create or replace function private.move_subitems()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.parent_id is null and new.group_id is distinct from old.group_id then
    update public.items set group_id = new.group_id where parent_id = new.id;
  end if;
  return null;
end;
$$;
create trigger items_move_subitems
  after update of group_id on public.items
  for each row execute function private.move_subitems();

revoke execute on function private.check_subitem() from public, anon, authenticated;
revoke execute on function private.move_subitems() from public, anon, authenticated;

-- Subitems that move because their parent moved aren't separate news.
create or replace function private.log_item_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_auto boolean := pg_trigger_depth() > 1;
  v_key text;
begin
  if current_setting('flow.copying', true) = 'on' then
    return null;
  end if;

  if tg_op = 'INSERT' then
    insert into public.item_activity (item_id, board_id, actor_id, automated, kind)
    values (new.id, new.board_id, v_actor, v_auto, 'created');
    return null;
  end if;

  if new.name is distinct from old.name then
    insert into public.item_activity (item_id, board_id, actor_id, automated, kind, old_value, new_value)
    values (new.id, new.board_id, v_actor, v_auto, 'renamed', to_jsonb(old.name), to_jsonb(new.name));
  end if;

  if new.group_id is distinct from old.group_id and new.parent_id is null then
    insert into public.item_activity (item_id, board_id, actor_id, automated, kind, old_value, new_value)
    values (new.id, new.board_id, v_actor, v_auto, 'moved', to_jsonb(old.group_id), to_jsonb(new.group_id));
  end if;

  if new.data is distinct from old.data then
    for v_key in
      select k from jsonb_object_keys(old.data) k
      union
      select k from jsonb_object_keys(new.data) k
    loop
      continue when (old.data -> v_key) is not distinct from (new.data -> v_key);
      continue when not private.is_uuid(v_key)
        or not exists (select 1 from public.board_columns c where c.id = v_key::uuid and c.board_id = new.board_id);
      insert into public.item_activity (item_id, board_id, actor_id, automated, kind, column_id, old_value, new_value)
      values (new.id, new.board_id, v_actor, v_auto, 'value', v_key::uuid, old.data -> v_key, new.data -> v_key);
    end loop;
  end if;
  return null;
end;
$$;

-- duplicate_board now keeps subitems under their (copied) parents.
create or replace function public.duplicate_board(p_board_id uuid, p_with_items boolean default true)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_board public.boards;
  v_new uuid := gen_random_uuid();
  v_map jsonb;
  v_files text[];
begin
  select * into v_board from public.boards where id = p_board_id;
  if not found then
    raise exception 'board_not_found';
  end if;

  select coalesce(jsonb_object_agg(old_id, gen_random_uuid()::text), '{}'::jsonb) into v_map
  from (
    select id::text as old_id from public.board_columns where board_id = p_board_id
    union all
    select id::text from public.groups where board_id = p_board_id
    union all
    select id::text from public.items where board_id = p_board_id and p_with_items
  ) ids;

  select coalesce(array_agg(id::text), '{}') into v_files
  from public.board_columns where board_id = p_board_id and type = 'file';

  perform set_config('flow.copying', 'on', true);

  insert into public.boards (id, workspace_id, name, description, item_label, position, view_settings)
  values (
    v_new,
    v_board.workspace_id,
    left(v_board.name || ' (copy)', 120),
    v_board.description,
    v_board.item_label,
    (select coalesce(max(position), 0) + 1 from public.boards where workspace_id = v_board.workspace_id),
    private.remap_ids(v_board.view_settings, v_map)
  );

  insert into public.board_columns (id, board_id, title, type, settings, width, position)
  select (v_map ->> id::text)::uuid, v_new, title, type, settings, width, position
  from public.board_columns where board_id = p_board_id;

  insert into public.groups (id, board_id, title, color, position, collapsed)
  select (v_map ->> id::text)::uuid, v_new, title, color, position, collapsed
  from public.groups where board_id = p_board_id;

  if p_with_items then
    -- Parents first, so each subitem's parent already exists.
    insert into public.items (id, board_id, group_id, parent_id, name, position, data)
    select
      (v_map ->> i.id::text)::uuid,
      v_new,
      (v_map ->> i.group_id::text)::uuid,
      (v_map ->> i.parent_id::text)::uuid,
      i.name,
      i.position,
      coalesce((
        select jsonb_object_agg(v_map ->> e.key, e.value)
        from jsonb_each(i.data) e
        where v_map ? e.key and not (e.key = any (v_files))
      ), '{}'::jsonb)
    from public.items i where i.board_id = p_board_id
    order by i.parent_id nulls first;

    insert into public.item_dependencies (board_id, item_id, depends_on)
    select v_new, (v_map ->> d.item_id::text)::uuid, (v_map ->> d.depends_on::text)::uuid
    from public.item_dependencies d where d.board_id = p_board_id;
  end if;

  insert into public.automations (board_id, enabled, trigger, action)
  select v_new, enabled, private.remap_ids(trigger, v_map), private.remap_ids(action, v_map)
  from public.automations where board_id = p_board_id;

  perform set_config('flow.copying', 'off', true);
  return v_new;
end;
$$;

-- =====================================================================
-- Guests: people with access to single boards, not the whole workspace.
-- =====================================================================
create table public.board_guests (
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);
create index board_guests_user_idx on public.board_guests(user_id);
create index board_guests_invited_by_idx on public.board_guests(invited_by);

create or replace function private.is_board_guest(b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.board_guests g where g.board_id = b and g.user_id = (select auth.uid()));
$$;

create or replace function private.board_workspace(b uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select workspace_id from public.boards where id = b;
$$;

-- Board access now means: a member of its workspace, or a guest on it.
create or replace function private.can_access_board(b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.boards bo
    join public.workspace_members m on m.workspace_id = bo.workspace_id
    where bo.id = b and m.user_id = (select auth.uid())
  ) or private.is_board_guest(b);
$$;

create or replace function private.user_can_access_board(p_user uuid, p_board uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.boards b
    join public.workspace_members m on m.workspace_id = b.workspace_id
    where b.id = p_board and m.user_id = p_user
  ) or exists (
    select 1 from public.board_guests g where g.board_id = p_board and g.user_id = p_user
  );
$$;

-- Guests and the people on their boards can see each other's names and avatars.
create or replace function private.shares_board_with(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.board_guests g
    where g.user_id = (select auth.uid()) and private.user_can_access_board(other, g.board_id)
  ) or exists (
    select 1 from public.board_guests g
    where g.user_id = other and private.can_access_board(g.board_id)
  );
$$;

revoke execute on function private.is_board_guest(uuid) from public, anon;
revoke execute on function private.board_workspace(uuid) from public, anon;
revoke execute on function private.shares_board_with(uuid) from public, anon;
grant execute on function private.is_board_guest(uuid), private.board_workspace(uuid), private.shares_board_with(uuid)
  to authenticated;

drop policy "profiles: read self and teammates" on public.profiles;
create policy "profiles: read self and teammates" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_workspace_with(id) or private.shares_board_with(id));

-- Guests can open and edit their boards (name, description, views) but not move or delete them.
create policy "boards: guests read" on public.boards for select to authenticated
  using (private.is_board_guest(id));
create policy "boards: guests edit" on public.boards for update to authenticated
  using (private.is_board_guest(id))
  with check (private.is_board_guest(id) and workspace_id = private.board_workspace(id));

alter table public.board_guests enable row level security;
create policy "guests: board people read" on public.board_guests for select to authenticated
  using (private.can_access_board(board_id));
create policy "guests: admins remove, or leave" on public.board_guests for delete to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_workspace_role(private.board_workspace(board_id), array['owner','admin']::public.workspace_role[])
  );
grant select, delete on public.board_guests to authenticated;
grant select, insert, delete on public.board_guests to service_role;

-- Everyone on a board, with their role there ("guest" for guests). Empty without access.
create or replace function public.board_people(p_board_id uuid)
returns table (id uuid, full_name text, email text, avatar_color text, role text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.email, p.avatar_color, m.role::text
  from public.boards b
  join public.workspace_members m on m.workspace_id = b.workspace_id
  join public.profiles p on p.id = m.user_id
  where b.id = p_board_id and private.can_access_board(p_board_id)
  union all
  select p.id, p.full_name, p.email, p.avatar_color, 'guest'
  from public.board_guests g
  join public.profiles p on p.id = g.user_id
  where g.board_id = p_board_id and private.can_access_board(p_board_id)
    and not exists (
      select 1 from public.boards b join public.workspace_members m on m.workspace_id = b.workspace_id
      where b.id = p_board_id and m.user_id = g.user_id
    );
$$;
revoke execute on function public.board_people(uuid) from public, anon;
grant execute on function public.board_people(uuid) to authenticated;

-- Guest invites notify with the board instead of a workspace.
grant select on public.boards to service_role;

-- =====================================================================
-- Dependencies: an item waits for other items on the same board.
-- =====================================================================
create table public.item_dependencies (
  board_id uuid not null references public.boards(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  depends_on uuid not null references public.items(id) on delete cascade,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (item_id, depends_on),
  check (item_id <> depends_on)
);
create index item_dependencies_board_idx on public.item_dependencies(board_id);
create index item_dependencies_depends_on_idx on public.item_dependencies(depends_on);
create index item_dependencies_created_by_idx on public.item_dependencies(created_by);

-- Both items on the dependency's board, and no loops (A waits for B waits for A).
create or replace function private.check_dependency()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.items where id in (new.item_id, new.depends_on) and board_id = new.board_id) <> 2 then
    raise exception 'dependency_other_board';
  end if;
  if exists (
    with recursive chain(id) as (
      select d.depends_on from public.item_dependencies d where d.item_id = new.depends_on
      union
      select d.depends_on from public.item_dependencies d join chain c on d.item_id = c.id
    )
    select 1 from chain where id = new.item_id
  ) then
    raise exception 'dependency_loop';
  end if;
  return new;
end;
$$;
create trigger item_dependencies_check
  before insert on public.item_dependencies
  for each row execute function private.check_dependency();
revoke execute on function private.check_dependency() from public, anon, authenticated;

alter table public.item_dependencies enable row level security;
create policy "dependencies: board access" on public.item_dependencies for all to authenticated
  using (private.can_access_board(board_id)) with check (private.can_access_board(board_id));
grant select, insert, delete on public.item_dependencies to authenticated;

alter publication supabase_realtime add table public.item_dependencies;

-- =====================================================================
-- Daily email digest of unread notifications.
-- =====================================================================
alter table public.profiles add column email_digest boolean not null default true;
grant update (email_digest) on public.profiles to authenticated;
alter table public.notifications add column emailed_at timestamptz;

-- Notifications for the digest: unread, not yet emailed, from the last week, for people who want it.
create or replace function public.digest_batch()
returns jsonb language sql stable security definer set search_path = '' as $$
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
    group by p.id
  ) s;
$$;

create or replace function public.mark_digest_sent(p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  update public.notifications set emailed_at = now() where id = any (p_ids);
$$;

revoke execute on function public.digest_batch() from public, anon, authenticated;
revoke execute on function public.mark_digest_sent(uuid[]) from public, anon, authenticated;
grant execute on function public.digest_batch(), public.mark_digest_sent(uuid[]) to service_role;

-- Policies are OR'd, so a guest who is a member of some other workspace could pass the
-- members' WITH CHECK by moving a board there (and then delete it). Boards never change
-- workspace in Flow, so only these columns can be updated at all.
revoke update on public.boards from authenticated;
grant update (name, description, item_label, view_settings, position) on public.boards to authenticated;

-- Same reasoning for rows that belong to a board: they can't be moved to another board
-- (which a guest could otherwise do by pointing them at a board in their own workspace).
revoke update on public.items, public.groups, public.board_columns, public.board_forms from authenticated;
grant update (group_id, parent_id, name, position, data) on public.items to authenticated;
grant update (title, color, position, collapsed) on public.groups to authenticated;
grant update (title, width, position, settings) on public.board_columns to authenticated;
grant update (title, description, name_label, success_message, fields, group_id, enabled) on public.board_forms to authenticated;
