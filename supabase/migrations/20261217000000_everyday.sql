-- Phase 5: profile settings, item activity, "My work" and board duplication.

-- ---------- Profiles ----------
-- People may change only their display name and avatar colour. (Email mirrors auth.users.)
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_color) on public.profiles to authenticated;
alter table public.profiles
  add constraint profiles_full_name_length check (char_length(full_name) between 1 and 80) not valid,
  add constraint profiles_avatar_color_check check (avatar_color in
    ('sage','ochre','oxblood','slate','plum','teal','terracotta','olive','rose','steel','ink','sand')) not valid;

-- ---------- Item activity ----------
create table public.item_activity (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade,
  -- null when nobody was signed in: a public form or the daily automation run
  actor_id uuid references public.profiles(id) on delete set null,
  -- true when an automation made the change on someone's behalf
  automated boolean not null default false,
  kind text not null check (kind in ('created', 'renamed', 'moved', 'value')),
  column_id uuid,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz not null default now()
);
create index item_activity_item_idx on public.item_activity(item_id, created_at desc);
create index item_activity_board_idx on public.item_activity(board_id);
create index item_activity_actor_idx on public.item_activity(actor_id);

alter table public.item_activity enable row level security;
create policy "activity: board members read" on public.item_activity for select to authenticated
  using (private.can_access_board(board_id));
grant select on public.item_activity to authenticated;

create or replace function private.log_item_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := (select auth.uid());
  v_auto boolean := pg_trigger_depth() > 1;
  v_key text;
begin
  -- Copies made by duplicate_board are not news.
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

  if new.group_id is distinct from old.group_id then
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
      -- Values cleared because their column was deleted are not item changes.
      continue when not private.is_uuid(v_key)
        or not exists (select 1 from public.board_columns c where c.id = v_key::uuid and c.board_id = new.board_id);
      insert into public.item_activity (item_id, board_id, actor_id, automated, kind, column_id, old_value, new_value)
      values (new.id, new.board_id, v_actor, v_auto, 'value', v_key::uuid, old.data -> v_key, new.data -> v_key);
    end loop;
  end if;
  return null;
end;
$$;

create trigger items_log_activity
  after insert or update of name, group_id, data on public.items
  for each row execute function private.log_item_activity();

revoke execute on function private.log_item_activity() from public, anon, authenticated;

-- ---------- My work ----------
-- Every item the signed-in person is in a People column of. RLS still applies.
create or replace function public.my_work()
returns setof public.items language sql stable security invoker set search_path = '' as $$
  select i.*
  from public.items i
  where exists (
    select 1 from public.board_columns c
    where c.board_id = i.board_id
      and c.type = 'person'
      and jsonb_typeof(i.data -> c.id::text) = 'array'
      and (i.data -> c.id::text) ? (select auth.uid())::text
  )
  order by i.updated_at desc
  limit 500;
$$;
revoke execute on function public.my_work() from public, anon;
grant execute on function public.my_work() to authenticated;

-- ---------- Duplicate a board ----------
-- Replaces every old id (a key of p_map) with its new id inside a JSON value.
create or replace function private.remap_ids(p_value jsonb, p_map jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_text text := p_value::text;
  v_old text;
begin
  if p_value is null then
    return null;
  end if;
  for v_old in select jsonb_object_keys(p_map) loop
    if position(v_old in v_text) > 0 then
      v_text := replace(v_text, v_old, p_map ->> v_old);
    end if;
  end loop;
  return v_text::jsonb;
end;
$$;
revoke execute on function private.remap_ids(jsonb, jsonb) from public, anon;
-- duplicate_board runs as the caller, so signed-in people need this pure helper.
grant execute on function private.remap_ids(jsonb, jsonb) to authenticated;

-- Security invoker: the caller must be able to read the board and create boards in its workspace.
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

  -- New ids for the columns, groups and (optionally) items.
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
    -- Stored files belong to the original board, so Files values are not copied.
    insert into public.items (id, board_id, group_id, name, position, data)
    select
      (v_map ->> i.id::text)::uuid,
      v_new,
      (v_map ->> i.group_id::text)::uuid,
      i.name,
      i.position,
      coalesce((
        select jsonb_object_agg(v_map ->> e.key, e.value)
        from jsonb_each(i.data) e
        where v_map ? e.key and not (e.key = any (v_files))
      ), '{}'::jsonb)
    from public.items i where i.board_id = p_board_id;
  end if;

  insert into public.automations (board_id, enabled, trigger, action)
  select v_new, enabled, private.remap_ids(trigger, v_map), private.remap_ids(action, v_map)
  from public.automations where board_id = p_board_id;

  perform set_config('flow.copying', 'off', true);
  return v_new;
end;
$$;
revoke execute on function public.duplicate_board(uuid, boolean) from public, anon;
grant execute on function public.duplicate_board(uuid, boolean) to authenticated;
