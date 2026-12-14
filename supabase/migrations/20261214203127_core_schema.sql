-- ============ Tables ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_color text not null default 'oxblood',
  created_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  color text not null default 'oxblood',
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create type public.workspace_role as enum ('owner', 'admin', 'member');

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.workspace_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members(user_id);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text,
  item_label text not null default 'Item',
  position double precision not null default 0,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index boards_workspace_idx on public.boards(workspace_id);

create table public.board_columns (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  type text not null check (type in ('status', 'person', 'date', 'text', 'number', 'checkbox')),
  settings jsonb not null default '{}'::jsonb,
  width integer not null default 160 check (width between 60 and 600),
  position double precision not null default 0,
  created_at timestamptz not null default now()
);
create index board_columns_board_idx on public.board_columns(board_id);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  color text not null default 'slate',
  position double precision not null default 0,
  collapsed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, board_id)
);
create index groups_board_idx on public.groups(board_id);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  group_id uuid not null,
  name text not null check (char_length(name) between 1 and 255),
  position double precision not null default 0,
  data jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- an item's group must belong to the same board
  foreign key (group_id, board_id) references public.groups(id, board_id) on delete cascade
);
create index items_board_idx on public.items(board_id);
create index items_group_idx on public.items(group_id, board_id);

-- ============ Helper functions (used by RLS) ============
create or replace function public.is_workspace_member(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.has_workspace_role(ws uuid, roles public.workspace_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = any(roles)
  );
$$;

create or replace function public.can_access_board(b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.boards bo
    join public.workspace_members m on m.workspace_id = bo.workspace_id
    where bo.id = b and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.shares_workspace_with(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members a
    join public.workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = (select auth.uid()) and b.user_id = other
  );
$$;

-- ============ Triggers ============
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  palette text[] := array['oxblood','ochre','sage','slate','plum','teal','terracotta','steel'];
begin
  insert into public.profiles (id, email, full_name, avatar_color)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    palette[1 + floor(random() * array_length(palette, 1))::int]
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_new_workspace()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  values (new.id, new.created_by, 'owner');
  return new;
end;
$$;

create trigger on_workspace_created
  after insert on public.workspaces
  for each row execute function public.handle_new_workspace();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger items_touch before update on public.items
  for each row execute function public.touch_updated_at();
create trigger boards_touch before update on public.boards
  for each row execute function public.touch_updated_at();

-- ============ Row level security ============
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.boards enable row level security;
alter table public.board_columns enable row level security;
alter table public.groups enable row level security;
alter table public.items enable row level security;

create policy "profiles: read self and teammates" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_workspace_with(id));
create policy "profiles: update self" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "workspaces: members read" on public.workspaces for select to authenticated
  using (public.is_workspace_member(id) or created_by = (select auth.uid()));
create policy "workspaces: create own" on public.workspaces for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy "workspaces: admins update" on public.workspaces for update to authenticated
  using (public.has_workspace_role(id, array['owner','admin']::public.workspace_role[]));
create policy "workspaces: owner deletes" on public.workspaces for delete to authenticated
  using (public.has_workspace_role(id, array['owner']::public.workspace_role[]));

create policy "members: read teammates" on public.workspace_members for select to authenticated
  using (public.is_workspace_member(workspace_id));
create policy "members: admins remove, or leave" on public.workspace_members for delete to authenticated
  using (user_id = (select auth.uid())
         or public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));

create policy "boards: members all" on public.boards for all to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy "columns: board access" on public.board_columns for all to authenticated
  using (public.can_access_board(board_id)) with check (public.can_access_board(board_id));
create policy "groups: board access" on public.groups for all to authenticated
  using (public.can_access_board(board_id)) with check (public.can_access_board(board_id));
create policy "items: board access" on public.items for all to authenticated
  using (public.can_access_board(board_id)) with check (public.can_access_board(board_id));

-- ============ RPCs ============
-- Creates a board with Flow's default columns, groups and a few starter items.
create or replace function public.create_board(p_workspace_id uuid, p_name text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_board uuid;
  v_status uuid;
  v_group uuid;
  v_pos double precision;
begin
  select coalesce(max(position), 0) + 1 into v_pos from public.boards where workspace_id = p_workspace_id;

  insert into public.boards (workspace_id, name, position)
  values (p_workspace_id, p_name, v_pos)
  returning id into v_board;

  insert into public.board_columns (board_id, title, type, position, width) values
    (v_board, 'Owner', 'person', 1, 110);
  insert into public.board_columns (board_id, title, type, position, width, settings) values
    (v_board, 'Status', 'status', 2, 160, jsonb_build_object('labels', jsonb_build_array(
      jsonb_build_object('id','working','text','Working on it','color','ochre'),
      jsonb_build_object('id','stuck','text','Stuck','color','oxblood'),
      jsonb_build_object('id','done','text','Done','color','sage'))))
    returning id into v_status;
  insert into public.board_columns (board_id, title, type, position, width) values
    (v_board, 'Due date', 'date', 3, 140);
  insert into public.board_columns (board_id, title, type, position, width, settings) values
    (v_board, 'Priority', 'status', 4, 140, jsonb_build_object('labels', jsonb_build_array(
      jsonb_build_object('id','critical','text','Critical','color','ink'),
      jsonb_build_object('id','high','text','High','color','plum'),
      jsonb_build_object('id','medium','text','Medium','color','slate'),
      jsonb_build_object('id','low','text','Low','color','steel'))));
  insert into public.board_columns (board_id, title, type, position, width) values
    (v_board, 'Notes', 'text', 5, 220);

  insert into public.groups (board_id, title, color, position)
  values (v_board, 'This week', 'slate', 1) returning id into v_group;
  insert into public.groups (board_id, title, color, position)
  values (v_board, 'Next week', 'sage', 2);

  insert into public.items (board_id, group_id, name, position, data) values
    (v_board, v_group, 'Item 1', 1, jsonb_build_object(v_status::text, 'working')),
    (v_board, v_group, 'Item 2', 2, jsonb_build_object(v_status::text, 'done')),
    (v_board, v_group, 'Item 3', 3, '{}'::jsonb);

  return v_board;
end;
$$;

-- First visit: make sure the user has a workspace to land in.
create or replace function public.ensure_default_workspace()
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_ws uuid;
begin
  select m.workspace_id into v_ws from public.workspace_members m
  where m.user_id = (select auth.uid()) order by m.created_at limit 1;

  if v_ws is null then
    insert into public.workspaces (name) values ('Main workspace') returning id into v_ws;
    perform public.create_board(v_ws, 'My first board');
  end if;
  return v_ws;
end;
$$;

-- Lock helpers down: only signed-in users call them.
revoke execute on function public.is_workspace_member(uuid) from public, anon;
revoke execute on function public.has_workspace_role(uuid, public.workspace_role[]) from public, anon;
revoke execute on function public.can_access_board(uuid) from public, anon;
revoke execute on function public.shares_workspace_with(uuid) from public, anon;
revoke execute on function public.create_board(uuid, text) from public, anon;
revoke execute on function public.ensure_default_workspace() from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_new_workspace() from public, anon, authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.has_workspace_role(uuid, public.workspace_role[]) to authenticated;
grant execute on function public.can_access_board(uuid) to authenticated;
grant execute on function public.shares_workspace_with(uuid) to authenticated;
grant execute on function public.create_board(uuid, text) to authenticated;
grant execute on function public.ensure_default_workspace() to authenticated;
