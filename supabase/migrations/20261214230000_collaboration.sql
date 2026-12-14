-- ============ Phase 2: updates (comments), notifications, invites, realtime ============

-- Lets item_updates point at (item, board) so an update can't claim the wrong board.
alter table public.items add constraint items_id_board_unique unique (id, board_id);

-- ---------- Item updates ----------
create table public.item_updates (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  board_id uuid not null references public.boards(id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 10000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  foreign key (item_id, board_id) references public.items(id, board_id) on delete cascade
);
create index item_updates_item_idx on public.item_updates(item_id, created_at desc);
create index item_updates_board_idx on public.item_updates(board_id);
create index item_updates_author_idx on public.item_updates(author_id);

alter table public.item_updates enable row level security;

create policy "updates: board members read" on public.item_updates for select to authenticated
  using (private.can_access_board(board_id));
create policy "updates: board members post as themselves" on public.item_updates for insert to authenticated
  with check (author_id = (select auth.uid()) and private.can_access_board(board_id));
create policy "updates: authors edit" on public.item_updates for update to authenticated
  using (author_id = (select auth.uid()) and private.can_access_board(board_id))
  with check (author_id = (select auth.uid()));
create policy "updates: authors or admins delete" on public.item_updates for delete to authenticated
  using (
    author_id = (select auth.uid())
    or exists (
      select 1 from public.boards b
      where b.id = board_id
        and private.has_workspace_role(b.workspace_id, array['owner','admin']::public.workspace_role[])
    )
  );

grant select, insert, delete on public.item_updates to authenticated;
grant update (body, edited_at) on public.item_updates to authenticated;
revoke all on public.item_updates from anon;

-- ---------- Notifications ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('mention', 'assigned', 'invited')),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  board_id uuid references public.boards(id) on delete cascade,
  item_id uuid references public.items(id) on delete cascade,
  update_id uuid references public.item_updates(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);
create index notifications_actor_idx on public.notifications(actor_id);
create index notifications_workspace_idx on public.notifications(workspace_id);
create index notifications_board_idx on public.notifications(board_id);
create index notifications_item_idx on public.notifications(item_id);
create index notifications_update_idx on public.notifications(update_id);

alter table public.notifications enable row level security;

-- Created only by triggers and the server; people read, mark read and clear their own.
create policy "notifications: read own" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "notifications: mark own read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "notifications: clear own" on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
revoke all on public.notifications from anon;

-- ---------- Triggers that create notifications ----------
create or replace function private.user_can_access_board(p_user uuid, p_board uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.boards b
    join public.workspace_members m on m.workspace_id = b.workspace_id
    where b.id = p_board and m.user_id = p_user
  );
$$;

-- Mentions are stored in the body as @[Name](user-uuid).
create or replace function private.notify_mentions()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_ws uuid;
begin
  select workspace_id into v_ws from public.boards where id = new.board_id;
  for v_user in
    select distinct (m[1])::uuid
    from regexp_matches(new.body, '@\[[^\]]{1,200}\]\(([0-9a-fA-F-]{36})\)', 'g') as m
  loop
    if v_user <> new.author_id and private.user_can_access_board(v_user, new.board_id) then
      insert into public.notifications (user_id, actor_id, kind, workspace_id, board_id, item_id, update_id)
      values (v_user, new.author_id, 'mention', v_ws, new.board_id, new.item_id, new.id);
    end if;
  end loop;
  return new;
end;
$$;

create trigger item_updates_notify_mentions
  after insert on public.item_updates
  for each row execute function private.notify_mentions();

-- Someone newly added to a People column hears about it.
create or replace function private.notify_assignments()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_col text;
  v_user text;
  v_ws uuid;
  v_actor uuid := (select auth.uid());
begin
  if new.data is not distinct from old.data then
    return new;
  end if;
  select workspace_id into v_ws from public.boards where id = new.board_id;
  for v_col in
    select c.id::text from public.board_columns c where c.board_id = new.board_id and c.type = 'person'
  loop
    if jsonb_typeof(new.data -> v_col) is distinct from 'array' then
      continue;
    end if;
    for v_user in
      select jsonb_array_elements_text(new.data -> v_col)
      except
      select jsonb_array_elements_text(
        case when jsonb_typeof(old.data -> v_col) = 'array' then old.data -> v_col else '[]'::jsonb end
      )
    loop
      if v_user ~ '^[0-9a-fA-F-]{36}$'
         and v_user::uuid is distinct from v_actor
         and private.user_can_access_board(v_user::uuid, new.board_id) then
        insert into public.notifications (user_id, actor_id, kind, workspace_id, board_id, item_id)
        values (v_user::uuid, v_actor, 'assigned', v_ws, new.board_id, new.id);
      end if;
    end loop;
  end loop;
  return new;
end;
$$;

create trigger items_notify_assignments
  after update of data on public.items
  for each row execute function private.notify_assignments();

revoke execute on function private.user_can_access_board(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.notify_mentions() from public, anon, authenticated;
revoke execute on function private.notify_assignments() from public, anon, authenticated;

-- ---------- Members ----------
-- Owners can't be removed (or leave) through the API: that would orphan the workspace.
drop policy "members: admins remove, or leave" on public.workspace_members;
create policy "members: admins remove, or leave" on public.workspace_members for delete to authenticated
  using (
    role <> 'owner'
    and (user_id = (select auth.uid())
         or private.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]))
  );

-- Finds an account by email for the invite flow. Server (service role) only.
create or replace function public.find_user_id_by_email(p_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;
revoke execute on function public.find_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.find_user_id_by_email(text) to service_role;

-- The invite server action adds members and notifies them with the service role.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.workspace_members, public.notifications to service_role;
grant select on public.profiles, public.workspaces to service_role;

-- ---------- Realtime ----------
alter publication supabase_realtime add table
  public.boards, public.board_columns, public.groups, public.items,
  public.item_updates, public.notifications;
