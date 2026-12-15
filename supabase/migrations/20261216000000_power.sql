-- ============ Phase 4: files, forms, automations, dashboards, templates ============

-- ---------- New column types ----------
-- file:  [{"path", "name", "size", "type"}] (objects in the board-files bucket)
-- email: "someone@example.com"
-- link:  "https://…"
alter table public.board_columns drop constraint board_columns_type_check;
alter table public.board_columns add constraint board_columns_type_check
  check (type in ('status', 'person', 'date', 'text', 'number', 'checkbox', 'timeline', 'file', 'email', 'link'));

-- ---------- Files ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('board-files', 'board-files', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;

-- Objects live at <board id>/<item id>/<random>-<file name>.
create or replace function private.board_of_path(p_name text)
returns uuid language sql immutable set search_path = '' as $$
  select case
    when split_part(p_name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then split_part(p_name, '/', 1)::uuid
  end;
$$;
grant execute on function private.board_of_path(text) to authenticated;

create policy "board files: members read" on storage.objects for select to authenticated
  using (bucket_id = 'board-files' and private.can_access_board(private.board_of_path(name)));
create policy "board files: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'board-files' and private.can_access_board(private.board_of_path(name)));
create policy "board files: members delete" on storage.objects for delete to authenticated
  using (bucket_id = 'board-files' and private.can_access_board(private.board_of_path(name)));

-- ---------- Forms ----------
create table public.board_forms (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null unique references public.boards(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  description text not null default '' check (char_length(description) <= 2000),
  name_label text not null default 'Name' check (char_length(name_label) between 1 and 120),
  success_message text not null default '' check (char_length(success_message) <= 500),
  -- [{"column_id": uuid, "label": text, "required": bool}]
  fields jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array'),
  group_id uuid references public.groups(id) on delete set null,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index board_forms_group_idx on public.board_forms(group_id);

create trigger board_forms_touch before update on public.board_forms
  for each row execute function private.touch_updated_at();

alter table public.board_forms enable row level security;
create policy "forms: board members manage" on public.board_forms for all to authenticated
  using (private.can_access_board(board_id)) with check (private.can_access_board(board_id));
grant select, insert, update, delete on public.board_forms to authenticated;
revoke all on public.board_forms from anon;

-- Recent submissions per form, for rate limiting. Not exposed through the API.
create table private.form_submissions (
  form_id uuid not null references public.board_forms(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index form_submissions_idx on private.form_submissions(form_id, created_at desc);
revoke all on private.form_submissions from public, anon, authenticated;

-- What a visitor needs to render an open form. Nothing else about the board leaks.
create or replace function public.get_public_form(p_form_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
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
  where f.id = p_form_id and f.enabled;
$$;

-- Turns one form answer into a cell value, or raises if it isn't valid for the column.
create or replace function private.form_value(p_type text, p_settings jsonb, p_answer jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_text text;
  v_from text;
  v_to text;
begin
  if p_answer is null or p_answer = 'null'::jsonb or p_answer = '""'::jsonb then
    return null;
  end if;
  if p_type in ('text', 'email', 'link', 'status', 'date') then
    if jsonb_typeof(p_answer) <> 'string' then raise exception 'invalid'; end if;
    v_text := btrim(p_answer #>> '{}');
    if v_text = '' then return null; end if;
  end if;

  case p_type
    when 'text' then
      if char_length(v_text) > 2000 then raise exception 'too_long'; end if;
      return to_jsonb(v_text);
    when 'email' then
      if char_length(v_text) > 254 or v_text !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
      return to_jsonb(v_text);
    when 'link' then
      if char_length(v_text) > 2000 or v_text !~* '^https?://[^\s]+$' then raise exception 'invalid_link'; end if;
      return to_jsonb(v_text);
    when 'status' then
      if not exists (select 1 from jsonb_array_elements(coalesce(p_settings -> 'labels', '[]'::jsonb)) l where l ->> 'id' = v_text) then
        raise exception 'invalid_option';
      end if;
      return to_jsonb(v_text);
    when 'date' then
      if v_text !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'invalid_date'; end if;
      perform v_text::date;
      return to_jsonb(v_text);
    when 'number' then
      if jsonb_typeof(p_answer) <> 'number' then raise exception 'invalid_number'; end if;
      return p_answer;
    when 'checkbox' then
      if p_answer = 'true'::jsonb then return p_answer; end if;
      return null;
    when 'timeline' then
      v_from := p_answer ->> 'from';
      v_to := p_answer ->> 'to';
      if v_from is null or v_to is null or v_from !~ '^\d{4}-\d{2}-\d{2}$' or v_to !~ '^\d{4}-\d{2}-\d{2}$'
         or v_from::date > v_to::date then
        raise exception 'invalid_range';
      end if;
      return jsonb_build_object('from', v_from, 'to', v_to);
    else
      raise exception 'unsupported';
  end case;
end;
$$;

-- Adds one item from a public form submission. Callable without signing in.
create or replace function public.submit_form(p_form_id uuid, p_name text, p_answers jsonb)
returns void language plpgsql security definer set search_path = '' as $$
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
  select * into v_form from public.board_forms where id = p_form_id and enabled;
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
  where g.board_id = v_form.board_id and g.id = v_form.group_id;
  if v_group is null then
    select g.id into v_group from public.groups g
    where g.board_id = v_form.board_id order by g.position limit 1;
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

revoke execute on function public.get_public_form(uuid) from public;
revoke execute on function public.submit_form(uuid, text, jsonb) from public;
grant execute on function public.get_public_form(uuid) to anon, authenticated;
grant execute on function public.submit_form(uuid, text, jsonb) to anon, authenticated;
revoke execute on function private.form_value(text, jsonb, jsonb) from public, anon, authenticated;

-- ---------- Notifications from automations ----------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('mention', 'assigned', 'invited', 'automation'));
alter table public.notifications add column message text check (char_length(message) <= 300);

-- ---------- Automations ----------
-- trigger: {"type": "item_created"}
--          {"type": "value_changed", "column": id, "to"?: value}
--          {"type": "date_arrives", "column": id}            (date or timeline start, checked daily)
-- action:  {"type": "set_value", "column": id, "value": json | "$today" | null}
--          {"type": "move_group", "group": id}
--          {"type": "assign", "column": person column id, "person": user id}
--          {"type": "notify", "people": [user ids], "column"?: person column id, "message": text}
create table public.automations (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  enabled boolean not null default true,
  trigger jsonb not null check (jsonb_typeof(trigger) = 'object'),
  action jsonb not null check (jsonb_typeof(action) = 'object'),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  run_count integer not null default 0,
  last_run_at timestamptz,
  last_error text
);
create index automations_board_idx on public.automations(board_id) where enabled;
create index automations_created_by_idx on public.automations(created_by);

alter table public.automations enable row level security;
create policy "automations: board members manage" on public.automations for all to authenticated
  using (private.can_access_board(board_id)) with check (private.can_access_board(board_id));
grant select, insert, delete on public.automations to authenticated;
grant update (enabled, trigger, action) on public.automations to authenticated;
revoke all on public.automations from anon;

create or replace function private.is_uuid(p text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$', false);
$$;

-- Carries out one automation's action on one item. Only ever touches that item's board.
create or replace function private.apply_automation(p_auto public.automations, p_item uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_item public.items;
  v_kind text := p_auto.action ->> 'type';
  v_col text := p_auto.action ->> 'column';
  v_val jsonb := p_auto.action -> 'value';
  v_group uuid;
  v_user uuid;
  v_ws uuid;
  v_pos double precision;
  v_people text[];
begin
  select * into v_item from public.items where id = p_item and board_id = p_auto.board_id;
  if not found then return; end if;

  if v_kind = 'set_value' then
    if v_col is null then return; end if;
    if v_val = '"$today"'::jsonb then
      v_val := to_jsonb(to_char(current_date, 'YYYY-MM-DD'));
    end if;
    if v_val is null or v_val = 'null'::jsonb then
      update public.items set data = data - v_col where id = p_item and data ? v_col;
    else
      update public.items set data = jsonb_set(data, array[v_col], v_val, true)
      where id = p_item and (data -> v_col) is distinct from v_val;
    end if;

  elsif v_kind = 'move_group' then
    if not private.is_uuid(p_auto.action ->> 'group') then return; end if;
    select id into v_group from public.groups
    where id = (p_auto.action ->> 'group')::uuid and board_id = v_item.board_id;
    if v_group is null or v_group = v_item.group_id then return; end if;
    select coalesce(max(position), 0) + 1 into v_pos from public.items where group_id = v_group;
    update public.items set group_id = v_group, position = v_pos where id = p_item;

  elsif v_kind = 'assign' then
    if v_col is null or not private.is_uuid(p_auto.action ->> 'person') then return; end if;
    v_user := (p_auto.action ->> 'person')::uuid;
    if not private.user_can_access_board(v_user, v_item.board_id) then return; end if;
    if jsonb_typeof(v_item.data -> v_col) = 'array' and (v_item.data -> v_col) ? v_user::text then return; end if;
    update public.items
    set data = jsonb_set(
      data, array[v_col],
      (case when jsonb_typeof(data -> v_col) = 'array' then data -> v_col else '[]'::jsonb end) || to_jsonb(v_user::text),
      true)
    where id = p_item;

  elsif v_kind = 'notify' then
    select workspace_id into v_ws from public.boards where id = v_item.board_id;
    v_people := array(
      select distinct p from (
        select jsonb_array_elements_text(
          case when jsonb_typeof(p_auto.action -> 'people') = 'array' then p_auto.action -> 'people' else '[]'::jsonb end) p
        union
        select jsonb_array_elements_text(
          case when v_col is not null and jsonb_typeof(v_item.data -> v_col) = 'array' then v_item.data -> v_col else '[]'::jsonb end)
      ) s
      where private.is_uuid(p)
    );
    foreach v_user in array v_people::uuid[] loop
      if private.user_can_access_board(v_user, v_item.board_id) then
        insert into public.notifications (user_id, actor_id, kind, workspace_id, board_id, item_id, message)
        values (v_user, null, 'automation', v_ws, v_item.board_id, p_item,
                left(coalesce(nullif(btrim(p_auto.action ->> 'message'), ''), 'An automation ran on this item'), 300));
      end if;
    end loop;
  else
    return;
  end if;

  update public.automations set run_count = run_count + 1, last_run_at = now(), last_error = null
  where id = p_auto.id;
end;
$$;

-- Runs a board's automations when an item is created or its values change.
-- Nested runs stop after a few levels, so two automations can't ping-pong forever.
create or replace function private.run_item_automations()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  a public.automations;
  v_col text;
begin
  if pg_trigger_depth() > 3 then
    return null;
  end if;
  for a in
    select * from public.automations where board_id = new.board_id and enabled order by created_at
  loop
    if tg_op = 'INSERT' then
      if a.trigger ->> 'type' <> 'item_created' then continue; end if;
    else
      if a.trigger ->> 'type' <> 'value_changed' then continue; end if;
      v_col := a.trigger ->> 'column';
      if v_col is null or (old.data -> v_col) is not distinct from (new.data -> v_col) then continue; end if;
      if a.trigger ? 'to' and (new.data -> v_col) is distinct from (a.trigger -> 'to') then continue; end if;
    end if;
    begin
      perform private.apply_automation(a, new.id);
    exception when others then
      update public.automations set last_error = left(sqlerrm, 300) where id = a.id;
    end;
  end loop;
  return null;
end;
$$;

create trigger items_run_automations
  after insert or update of data on public.items
  for each row execute function private.run_item_automations();

-- Daily: "when <date> arrives" automations, for items whose date (or timeline start) is today.
create or replace function private.run_date_automations()
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.automations;
  v_item uuid;
  v_today text := to_char(current_date, 'YYYY-MM-DD');
  v_col text;
begin
  for a in
    select * from public.automations where enabled and trigger ->> 'type' = 'date_arrives'
  loop
    v_col := a.trigger ->> 'column';
    for v_item in
      select id from public.items
      where board_id = a.board_id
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

revoke execute on function private.is_uuid(text) from public, anon, authenticated;
revoke execute on function private.apply_automation(public.automations, uuid) from public, anon, authenticated;
revoke execute on function private.run_item_automations() from public, anon, authenticated;
revoke execute on function private.run_date_automations() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('flow-date-automations', '0 7 * * *', 'select private.run_date_automations()');

-- ---------- Dashboards ----------
create table public.dashboards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  position double precision not null default 0,
  -- [{"id", "type", "title", "boards": [ids], "columns": {board id: column id}, ...}]
  widgets jsonb not null default '[]'::jsonb check (jsonb_typeof(widgets) = 'array'),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index dashboards_workspace_idx on public.dashboards(workspace_id);
create index dashboards_created_by_idx on public.dashboards(created_by);

create trigger dashboards_touch before update on public.dashboards
  for each row execute function private.touch_updated_at();

alter table public.dashboards enable row level security;
create policy "dashboards: workspace members manage" on public.dashboards for all to authenticated
  using (private.is_workspace_member(workspace_id)) with check (private.is_workspace_member(workspace_id));
grant select, insert, update, delete on public.dashboards to authenticated;
revoke all on public.dashboards from anon;

-- ---------- Board templates ----------
-- Builds a board from a template spec:
-- {"item_label", "columns": [{"key", "title", "type", "width"?, "settings"?}],
--  "groups": [{"title", "color"}], "items": [{"group": index, "name", "data": {column key: value}}],
--  "views": {"kanban": {"column": key}, …}}
-- Security invoker: RLS decides whether the caller may add boards to the workspace.
create or replace function public.create_board_from_spec(p_workspace_id uuid, p_name text, p_spec jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_board uuid;
  v_pos double precision;
  v_id uuid;
  v_cols jsonb := '{}'::jsonb;
  v_groups uuid[] := '{}';
  v_data jsonb;
  v_views jsonb := '{}'::jsonb;
  c jsonb;
  g jsonb;
  i jsonb;
  k text;
  n integer := 0;
begin
  if jsonb_typeof(p_spec) <> 'object'
     or jsonb_array_length(coalesce(p_spec -> 'columns', '[]'::jsonb)) > 30
     or jsonb_array_length(coalesce(p_spec -> 'groups', '[]'::jsonb)) > 20
     or jsonb_array_length(coalesce(p_spec -> 'items', '[]'::jsonb)) > 200 then
    raise exception 'invalid template';
  end if;

  select coalesce(max(position), 0) + 1 into v_pos from public.boards where workspace_id = p_workspace_id;
  insert into public.boards (workspace_id, name, item_label, position)
  values (p_workspace_id, coalesce(nullif(btrim(p_name), ''), 'New board'),
          left(coalesce(nullif(btrim(p_spec ->> 'item_label'), ''), 'Item'), 40), v_pos)
  returning id into v_board;

  for c in select * from jsonb_array_elements(coalesce(p_spec -> 'columns', '[]'::jsonb)) loop
    n := n + 1;
    insert into public.board_columns (board_id, title, type, width, position, settings)
    values (v_board, c ->> 'title', c ->> 'type', coalesce((c ->> 'width')::integer, 160), n,
            case when jsonb_typeof(c -> 'settings') = 'object' then c -> 'settings' else '{}'::jsonb end)
    returning id into v_id;
    v_cols := v_cols || jsonb_build_object(coalesce(c ->> 'key', n::text), v_id::text);
  end loop;

  n := 0;
  for g in select * from jsonb_array_elements(coalesce(p_spec -> 'groups', '[]'::jsonb)) loop
    n := n + 1;
    insert into public.groups (board_id, title, color, position)
    values (v_board, g ->> 'title', coalesce(g ->> 'color', 'slate'), n)
    returning id into v_id;
    v_groups := v_groups || v_id;
  end loop;
  if coalesce(array_length(v_groups, 1), 0) = 0 then
    insert into public.groups (board_id, title, color, position) values (v_board, 'Group 1', 'slate', 1)
    returning id into v_id;
    v_groups := array[v_id];
  end if;

  n := 0;
  for i in select * from jsonb_array_elements(coalesce(p_spec -> 'items', '[]'::jsonb)) loop
    n := n + 1;
    v_data := '{}'::jsonb;
    if jsonb_typeof(i -> 'data') = 'object' then
      for k in select jsonb_object_keys(i -> 'data') loop
        if v_cols ? k then
          v_data := v_data || jsonb_build_object(v_cols ->> k, i -> 'data' -> k);
        end if;
      end loop;
    end if;
    insert into public.items (board_id, group_id, name, position, data)
    values (v_board,
            v_groups[least(greatest(coalesce((i ->> 'group')::integer, 0), 0), array_length(v_groups, 1) - 1) + 1],
            i ->> 'name', n, v_data);
  end loop;

  if jsonb_typeof(p_spec -> 'views') = 'object' then
    for k in select jsonb_object_keys(p_spec -> 'views') loop
      if v_cols ? (p_spec -> 'views' -> k ->> 'column') then
        v_views := v_views || jsonb_build_object(k, jsonb_build_object('column', v_cols ->> (p_spec -> 'views' -> k ->> 'column')));
      end if;
    end loop;
    update public.boards set view_settings = v_views where id = v_board;
  end if;

  return v_board;
end;
$$;

revoke execute on function public.create_board_from_spec(uuid, text, jsonb) from public, anon;
grant execute on function public.create_board_from_spec(uuid, text, jsonb) to authenticated;
