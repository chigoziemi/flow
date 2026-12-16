-- ============ Phase 9: integrations ============
-- Personal API tokens and a REST API (/api/v1), outgoing webhooks per board (signed, retried,
-- logged) and Slack posts through the same pipeline.
--
-- The API calls public.api_* functions with the caller's token. Each one checks the token,
-- then acts as its owner: auth.uid() returns them for the rest of the transaction, so the
-- activity log, mentions and the existing permission checks all see the right person.
-- Webhooks are sent from the database with pg_net, so every change is covered however it
-- was made (the app, the API, a form, an automation).

create extension if not exists pg_net with schema extensions;

-- Where links in webhook payloads and Slack messages point.
create table if not exists private.app_settings (key text primary key, value text not null);
insert into private.app_settings (key, value) values ('site_url', 'https://flow.regwell.co.uk')
on conflict (key) do nothing;

-- ---------- API tokens ----------
create table public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- sha-256 of the token; the token itself is shown once and never stored
  token_hash text not null unique,
  -- the token's last four characters, to tell tokens apart
  hint text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  -- a simple per-minute rate limit
  window_start timestamptz,
  window_count integer not null default 0
);
create index api_tokens_user_idx on public.api_tokens(user_id);

alter table public.api_tokens enable row level security;
create policy "tokens: owners read" on public.api_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy "tokens: owners revoke" on public.api_tokens for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.api_tokens from anon, authenticated;
grant select (id, name, hint, created_at, last_used_at) on public.api_tokens to authenticated;
grant delete on public.api_tokens to authenticated;

-- Makes a token for the signed-in person and returns it. It can't be shown again.
create or replace function public.create_api_token(p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_token text;
begin
  if v_user is null then
    raise exception 'not_allowed';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'invalid_name';
  end if;
  if (select count(*) from public.api_tokens where user_id = v_user) >= 20 then
    raise exception 'too_many_tokens';
  end if;
  v_token := 'flow_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.api_tokens (user_id, name, token_hash, hint)
  values (v_user, btrim(p_name), encode(extensions.digest(v_token, 'sha256'), 'hex'), right(v_token, 4));
  return v_token;
end;
$$;
revoke execute on function public.create_api_token(text) from public, anon;
grant execute on function public.create_api_token(text) to authenticated;

-- Checks a token, counts the request and makes auth.uid() return its owner for this transaction.
create or replace function private.api_user(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_row public.api_tokens;
begin
  if p_token is null or p_token !~ '^flow_[0-9a-f]{48}$' then
    raise exception 'invalid_token';
  end if;
  select * into v_row from public.api_tokens
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;
  if not found then
    raise exception 'invalid_token';
  end if;
  if v_row.window_start is null or v_row.window_start < now() - interval '1 minute' then
    update public.api_tokens set window_start = now(), window_count = 1, last_used_at = now() where id = v_row.id;
  elsif v_row.window_count >= 120 then
    raise exception 'rate_limited';
  else
    update public.api_tokens set window_count = window_count + 1, last_used_at = now() where id = v_row.id;
  end if;
  perform set_config('request.jwt.claim.sub', v_row.user_id::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_row.user_id, 'role', 'authenticated')::text, true);
  return v_row.user_id;
end;
$$;

-- ---------- API helpers ----------
create or replace function private.api_board_access(p_user uuid, p_board uuid, p_edit boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_access text := private.user_board_access(p_user, p_board);
begin
  if v_access is null then
    raise exception 'not_found';
  end if;
  if p_edit and v_access <> 'edit' then
    raise exception 'not_allowed';
  end if;
end;
$$;

create or replace function private.api_item_json(p_item public.items)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_item.id,
    'board_id', p_item.board_id,
    'group_id', p_item.group_id,
    'parent_id', p_item.parent_id,
    'name', p_item.name,
    'position', p_item.position,
    'values', p_item.data,
    'created_at', p_item.created_at,
    'updated_at', p_item.updated_at,
    'url', (select value from private.app_settings where key = 'site_url')
           || '/boards/' || p_item.board_id || '?item=' || p_item.id
  );
$$;

-- Turns one API value into what the board stores, or raises 'invalid: <column>: <reason>'.
create or replace function private.api_value(p_column public.board_columns, p_value jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_text text;
  v_ids jsonb := '[]'::jsonb;
  v_el jsonb;
  v_id uuid;
begin
  if p_value is null or p_value = 'null'::jsonb then
    return null;
  end if;
  begin
    case p_column.type
      when 'status' then
        if jsonb_typeof(p_value) <> 'string' then raise exception 'expected a label'; end if;
        v_text := btrim(p_value #>> '{}');
        if v_text = '' then return null; end if;
        -- A label's id, or its text in any case.
        select l ->> 'id' into v_text
        from jsonb_array_elements(coalesce(p_column.settings -> 'labels', '[]'::jsonb)) l
        where l ->> 'id' = v_text or lower(l ->> 'text') = lower(v_text)
        order by (l ->> 'id' = v_text) desc
        limit 1;
        if v_text is null then raise exception 'no such label'; end if;
        return to_jsonb(v_text);
      when 'person' then
        if jsonb_typeof(p_value) <> 'array' then raise exception 'expected a list of user ids or emails'; end if;
        for v_el in select * from jsonb_array_elements(p_value) loop
          if jsonb_typeof(v_el) <> 'string' then raise exception 'expected a list of user ids or emails'; end if;
          v_text := btrim(v_el #>> '{}');
          if private.is_uuid(v_text) then
            v_id := v_text::uuid;
          else
            select id into v_id from public.profiles where lower(email) = lower(v_text);
          end if;
          if v_id is null or not private.user_can_access_board(v_id, p_column.board_id) then
            raise exception '% is not on this board', v_text;
          end if;
          if not v_ids @> to_jsonb(v_id::text) then
            v_ids := v_ids || to_jsonb(v_id::text);
          end if;
          v_id := null;
        end loop;
        return nullif(v_ids, '[]'::jsonb);
      when 'connect' then
        if jsonb_typeof(p_value) <> 'array' then raise exception 'expected a list of item ids'; end if;
        for v_el in select * from jsonb_array_elements(p_value) loop
          v_text := v_el #>> '{}';
          if not private.is_uuid(v_text) or not exists (
            select 1 from public.items
            where id = v_text::uuid and deleted_at is null and board_id::text = p_column.settings ->> 'board_id'
          ) then
            raise exception 'item % is not on the connected board', v_text;
          end if;
          if not v_ids @> to_jsonb(v_text) then
            v_ids := v_ids || to_jsonb(v_text);
          end if;
        end loop;
        return nullif(v_ids, '[]'::jsonb);
      when 'time' then
        if jsonb_typeof(p_value -> 'total') <> 'number' or (p_value ->> 'total')::numeric < 0 then
          raise exception 'expected {"total": seconds}';
        end if;
        return jsonb_build_object('total', floor((p_value ->> 'total')::numeric)::bigint);
      when 'checkbox' then
        if jsonb_typeof(p_value) <> 'boolean' then raise exception 'expected true or false'; end if;
        return private.form_value('checkbox', p_column.settings, p_value);
      when 'text', 'email', 'link', 'date', 'number', 'timeline' then
        return private.form_value(p_column.type, p_column.settings, p_value);
      else
        raise exception 'can''t be set through the API';
    end case;
  exception when raise_exception or data_exception then
    raise exception 'invalid: %: %', p_column.title, sqlerrm;
  end;
end;
$$;

-- Applies {column id or title: value} to an item's values. Unknown columns are an error.
create or replace function private.api_values(p_board uuid, p_data jsonb, p_values jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_key text;
  v_value jsonb;
  v_col public.board_columns;
  v_new jsonb;
  v_data jsonb := coalesce(p_data, '{}'::jsonb);
begin
  if p_values is null or p_values = 'null'::jsonb then
    return v_data;
  end if;
  if jsonb_typeof(p_values) <> 'object' then
    raise exception 'invalid: values must be an object';
  end if;
  for v_key, v_value in select * from jsonb_each(p_values) loop
    v_col := null;
    if private.is_uuid(v_key) then
      select * into v_col from public.board_columns where board_id = p_board and id = v_key::uuid;
    end if;
    if v_col.id is null then
      select * into v_col from public.board_columns where board_id = p_board and lower(title) = lower(btrim(v_key))
      order by position limit 1;
    end if;
    if v_col.id is null then
      raise exception 'invalid: no column called %', v_key;
    end if;
    v_new := private.api_value(v_col, v_value);
    if v_new is null then
      v_data := v_data - v_col.id::text;
    else
      v_data := jsonb_set(v_data, array[v_col.id::text], v_new, true);
    end if;
  end loop;
  return v_data;
end;
$$;

-- ---------- API ----------
create or replace function public.api_me(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
begin
  return (select jsonb_build_object('id', id, 'name', full_name, 'email', email) from public.profiles where id = v_user);
end;
$$;

create or replace function public.api_boards(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', b.id,
      'name', b.name,
      'description', b.description,
      'workspace', jsonb_build_object('id', w.id, 'name', w.name),
      'access', private.user_board_access(v_user, b.id),
      'private', b.private,
      'archived', b.archived_at is not null
    ) order by w.name, b.position)
    from public.boards b
    join public.workspaces w on w.id = b.workspace_id
    where b.deleted_at is null
      and (exists (select 1 from public.workspace_members m where m.workspace_id = b.workspace_id and m.user_id = v_user)
           or exists (select 1 from public.board_guests g where g.board_id = b.id and g.user_id = v_user))
      and private.user_board_access(v_user, b.id) is not null
  ), '[]'::jsonb);
end;
$$;

create or replace function public.api_board(p_token text, p_board uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
  v_board public.boards;
begin
  perform private.api_board_access(v_user, p_board, false);
  select * into v_board from public.boards where id = p_board;
  return jsonb_build_object(
    'id', v_board.id,
    'name', v_board.name,
    'description', v_board.description,
    'workspace_id', v_board.workspace_id,
    'access', private.user_board_access(v_user, p_board),
    'private', v_board.private,
    'archived', v_board.archived_at is not null,
    'columns', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'type', c.type, 'settings', c.settings)
                       order by c.position)
      from public.board_columns c where c.board_id = p_board
    ), '[]'::jsonb),
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'color', g.color, 'position', g.position)
                       order by g.position)
      from public.groups g where g.board_id = p_board and g.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.api_items(
  p_token text, p_board uuid, p_group uuid default null, p_updated_since timestamptz default null,
  p_limit integer default 100, p_offset integer default 0
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 500);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_items jsonb;
begin
  perform private.api_board_access(v_user, p_board, false);
  select coalesce(jsonb_agg(private.api_item_json(x.item) order by x.n), '[]'::jsonb)
  into v_items
  from (
    select i as item, row_number() over (order by g.position, i.parent_id nulls first, i.position, i.id) as n
    from public.items i join public.groups g on g.id = i.group_id
    where i.board_id = p_board and i.deleted_at is null and g.deleted_at is null
      and (p_group is null or i.group_id = p_group)
      and (p_updated_since is null or i.updated_at > p_updated_since)
    order by n
    limit v_limit + 1 offset v_offset
  ) x;
  return jsonb_build_object(
    'items', case when jsonb_array_length(v_items) > v_limit then v_items - v_limit else v_items end,
    'has_more', jsonb_array_length(v_items) > v_limit,
    'next_offset', case when jsonb_array_length(v_items) > v_limit then v_offset + v_limit end
  );
end;
$$;

create or replace function private.api_live_item(p_item uuid)
returns public.items language plpgsql stable security definer set search_path = '' as $$
declare
  v_item public.items;
begin
  select i.* into v_item from public.items i join public.groups g on g.id = i.group_id
  where i.id = p_item and i.deleted_at is null and g.deleted_at is null;
  if not found then
    raise exception 'not_found';
  end if;
  return v_item;
end;
$$;

create or replace function public.api_item(p_token text, p_item uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
  v_item public.items := private.api_live_item(p_item);
begin
  perform private.api_board_access(v_user, v_item.board_id, false);
  return private.api_item_json(v_item);
end;
$$;

create or replace function public.api_create_item(
  p_token text, p_board uuid, p_name text, p_group uuid default null, p_values jsonb default null,
  p_parent uuid default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
  v_group uuid := p_group;
  v_parent public.items;
  v_item public.items;
begin
  perform private.api_board_access(v_user, p_board, true);
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 255 then
    raise exception 'invalid: name must be 1 to 255 characters';
  end if;
  if p_parent is not null then
    v_parent := private.api_live_item(p_parent);
    if v_parent.board_id <> p_board or v_parent.parent_id is not null then
      raise exception 'invalid: parent_id must be a top-level item on this board';
    end if;
    v_group := v_parent.group_id;
  elsif v_group is null then
    select id into v_group from public.groups where board_id = p_board and deleted_at is null order by position limit 1;
  elsif not exists (select 1 from public.groups where id = v_group and board_id = p_board and deleted_at is null) then
    raise exception 'invalid: group_id is not a group on this board';
  end if;

  insert into public.items (board_id, group_id, parent_id, name, position, data)
  values (
    p_board, v_group, p_parent, btrim(p_name),
    coalesce((select max(position) from public.items
              where board_id = p_board and group_id = v_group and parent_id is not distinct from p_parent
                and deleted_at is null), 0) + 1,
    private.api_values(p_board, '{}'::jsonb, p_values)
  )
  returning * into v_item;
  return private.api_item_json(v_item);
end;
$$;

create or replace function public.api_update_item(
  p_token text, p_item uuid, p_name text default null, p_group uuid default null, p_values jsonb default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
  v_item public.items := private.api_live_item(p_item);
begin
  perform private.api_board_access(v_user, v_item.board_id, true);
  if p_name is not null and char_length(btrim(p_name)) not between 1 and 255 then
    raise exception 'invalid: name must be 1 to 255 characters';
  end if;
  if p_group is not null and p_group <> v_item.group_id then
    if v_item.parent_id is not null then
      raise exception 'invalid: subitems stay in their parent''s group';
    end if;
    if not exists (select 1 from public.groups where id = p_group and board_id = v_item.board_id and deleted_at is null) then
      raise exception 'invalid: group_id is not a group on this board';
    end if;
  end if;

  update public.items set
    name = coalesce(btrim(p_name), name),
    group_id = coalesce(p_group, group_id),
    position = case when p_group is not null and p_group <> group_id then
      coalesce((select max(i.position) from public.items i
                where i.group_id = p_group and i.parent_id is null and i.deleted_at is null), 0) + 1
      else position end,
    data = private.api_values(board_id, data, p_values)
  where id = p_item
  returning * into v_item;
  return private.api_item_json(v_item);
end;
$$;

create or replace function public.api_trash_item(p_token text, p_item uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
  v_item public.items := private.api_live_item(p_item);
begin
  perform private.api_board_access(v_user, v_item.board_id, true);
  return jsonb_build_object('trash_id', public.trash_items(array[p_item]));
end;
$$;

create or replace function public.api_item_updates(p_token text, p_item uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
  v_item public.items := private.api_live_item(p_item);
begin
  perform private.api_board_access(v_user, v_item.board_id, false);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', u.id, 'body', u.body, 'created_at', u.created_at, 'edited_at', u.edited_at,
      'author', jsonb_build_object('id', p.id, 'name', p.full_name)
    ) order by u.created_at desc)
    from (select * from public.item_updates where item_id = p_item order by created_at desc limit 100) u
    left join public.profiles p on p.id = u.author_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.api_post_update(p_token text, p_item uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.api_user(p_token);
  v_item public.items := private.api_live_item(p_item);
  v_update public.item_updates;
begin
  perform private.api_board_access(v_user, v_item.board_id, true);
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 10000 then
    raise exception 'invalid: body must be 1 to 10,000 characters';
  end if;
  insert into public.item_updates (item_id, board_id, author_id, body)
  values (p_item, v_item.board_id, v_user, btrim(p_body))
  returning * into v_update;
  return jsonb_build_object('id', v_update.id, 'body', v_update.body, 'created_at', v_update.created_at,
                            'author', jsonb_build_object('id', v_user));
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'api_me(text)', 'api_boards(text)', 'api_board(text, uuid)',
    'api_items(text, uuid, uuid, timestamptz, integer, integer)', 'api_item(text, uuid)',
    'api_create_item(text, uuid, text, uuid, jsonb, uuid)', 'api_update_item(text, uuid, text, uuid, jsonb)',
    'api_trash_item(text, uuid)', 'api_item_updates(text, uuid)', 'api_post_update(text, uuid, text)'
  ] loop
    execute format('revoke execute on function public.%s from public', f);
    -- The token is the credential, so the API needs no signed-in session.
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end;
$$;

-- ---------- Webhooks ----------
-- https only, a public host name on the default port: no IP addresses, no local names.
create or replace function private.webhook_url_ok(p_kind text, p_url text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  v_host text;
begin
  if p_url is null or char_length(p_url) > 2000 or p_url ~ '\s' then
    return false;
  end if;
  if p_kind = 'slack' then
    return p_url ~ '^https://hooks\.slack\.com/services/[A-Za-z0-9/_-]+$';
  end if;
  v_host := lower(substring(p_url from '^https://([^/?#]*)'));
  if v_host is null or v_host = '' or v_host ~ '[@:\[\]]' then
    return false; -- user info, a port or an IPv6 address
  end if;
  return v_host ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$'
    and v_host !~ '\.(local|localhost|internal|lan|home|corp|intranet|test|invalid|example)$';
end;
$$;
-- The table's check constraint runs as whoever adds the webhook.
grant execute on function private.webhook_url_ok(text, text) to authenticated;

create table public.webhooks (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  kind text not null default 'webhook' check (kind in ('webhook', 'slack')),
  url text not null,
  events text[] not null default array['item.created', 'item.updated', 'item.deleted', 'item.restored', 'update.created'],
  secret text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  active boolean not null default true,
  -- failed deliveries in a row; the webhook switches itself off at 15
  failures integer not null default 0,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint webhooks_url_check check (private.webhook_url_ok(kind, url)),
  constraint webhooks_events_check check (
    cardinality(events) > 0
    and events <@ array['item.created', 'item.updated', 'item.deleted', 'item.restored', 'update.created']
  )
);
create index webhooks_board_idx on public.webhooks(board_id) where active;
create index webhooks_created_by_idx on public.webhooks(created_by);

alter table public.webhooks enable row level security;
create policy "webhooks: managers read" on public.webhooks for select to authenticated
  using (private.can_manage_board(board_id));
create policy "webhooks: managers add" on public.webhooks for insert to authenticated
  with check (private.can_manage_board(board_id));
create policy "webhooks: managers change" on public.webhooks for update to authenticated
  using (private.can_manage_board(board_id)) with check (private.can_manage_board(board_id));
create policy "webhooks: managers remove" on public.webhooks for delete to authenticated
  using (private.can_manage_board(board_id));
revoke all on public.webhooks from anon, authenticated;
grant select, delete on public.webhooks to authenticated;
grant insert (board_id, kind, url, events) on public.webhooks to authenticated;
grant update (url, events, active) on public.webhooks to authenticated;

-- Switching a webhook back on gives it a fresh start.
create or replace function private.webhook_reset_failures()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.active and not old.active then
    new.failures := 0;
  end if;
  return new;
end;
$$;
create trigger webhooks_reset_failures before update of active on public.webhooks
  for each row execute function private.webhook_reset_failures();

create table public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid not null references public.webhooks(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade,
  event text not null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'delivered', 'failed')),
  attempts integer not null default 0,
  request_id bigint,
  sent_at timestamptz,
  response_status integer,
  response_body text,
  next_attempt_at timestamptz not null default now(),
  delivered_at timestamptz,
  created_at timestamptz not null default now()
);
create index webhook_deliveries_due_idx on public.webhook_deliveries(status, next_attempt_at)
  where status in ('pending', 'sending');
create index webhook_deliveries_webhook_idx on public.webhook_deliveries(webhook_id, created_at desc);
create index webhook_deliveries_board_idx on public.webhook_deliveries(board_id);

alter table public.webhook_deliveries enable row level security;
create policy "deliveries: managers read" on public.webhook_deliveries for select to authenticated
  using (private.can_manage_board(board_id));
revoke all on public.webhook_deliveries from anon, authenticated;
grant select on public.webhook_deliveries to authenticated;

-- A cell's value as people read it, for Slack messages.
create or replace function private.display_value(p_column public.board_columns, p_value jsonb)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_value is null or p_value = 'null'::jsonb then '(empty)'
    when p_column.type = 'status' then coalesce((
      select l ->> 'text' from jsonb_array_elements(coalesce(p_column.settings -> 'labels', '[]'::jsonb)) l
      where l ->> 'id' = p_value #>> '{}' limit 1), '(empty)')
    when p_column.type = 'person' and jsonb_typeof(p_value) = 'array' then coalesce((
      select string_agg(coalesce(p.full_name, p.email), ', ')
      from jsonb_array_elements_text(p_value) v join public.profiles p on p.id::text = v), '(empty)')
    when p_column.type = 'checkbox' then case when p_value = 'true'::jsonb then 'checked' else 'unchecked' end
    when p_column.type = 'timeline' then (p_value ->> 'from') || ' to ' || (p_value ->> 'to')
    when p_column.type = 'time' then round(coalesce((p_value ->> 'total')::numeric, 0) / 3600, 1) || 'h logged'
    when p_column.type = 'connect' and jsonb_typeof(p_value) = 'array' then coalesce((
      select string_agg(i.name, ', ') from jsonb_array_elements_text(p_value) v join public.items i on i.id::text = v),
      '(empty)')
    when p_column.type = 'file' and jsonb_typeof(p_value) = 'array' then jsonb_array_length(p_value) || ' file(s)'
    when jsonb_typeof(p_value) in ('string', 'number', 'boolean') then p_value #>> '{}'
    else p_value::text
  end;
$$;

-- Escapes text for Slack's message format.
create or replace function private.slack_escape(p_text text)
returns text language sql immutable set search_path = '' as $$
  select replace(replace(replace(coalesce(p_text, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
$$;

create or replace function private.slack_text(p_payload jsonb)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_who text := coalesce(p_payload #>> '{actor,name}', case when (p_payload ->> 'automated')::boolean then 'An automation' else 'Someone' end);
  v_item text := '<' || (p_payload #>> '{item,url}') || '|' || private.slack_escape(p_payload #>> '{item,name}') || '>';
  v_board text := private.slack_escape(p_payload #>> '{board,name}');
  v_lines text[] := '{}';
  v_change jsonb;
begin
  v_who := '*' || private.slack_escape(v_who) || '*';
  case p_payload ->> 'event'
    when 'item.created' then
      return v_who || ' added ' || v_item || ' to *' || v_board || '*';
    when 'item.deleted' then
      return v_who || ' moved *' || private.slack_escape(p_payload #>> '{item,name}') || '* on *' || v_board || '* to the trash';
    when 'item.restored' then
      return v_who || ' restored ' || v_item || ' on *' || v_board || '*';
    when 'update.created' then
      return v_who || ' commented on ' || v_item || ' (*' || v_board || '*)' || E'\n>'
        || replace(private.slack_escape(left(p_payload #>> '{update,body}', 300)), E'\n', E'\n>');
    when 'item.updated' then
      if p_payload #> '{changes,name}' is not null then
        v_lines := v_lines || ('Name: ' || private.slack_escape(p_payload #>> '{changes,name,old}') || ' → '
                               || private.slack_escape(p_payload #>> '{changes,name,new}'));
      end if;
      if p_payload #> '{changes,group}' is not null then
        v_lines := v_lines || ('Group: ' || private.slack_escape(p_payload #>> '{changes,group,old}') || ' → '
                               || private.slack_escape(p_payload #>> '{changes,group,new}'));
      end if;
      for v_change in select * from jsonb_array_elements(coalesce(p_payload #> '{changes,values}', '[]'::jsonb)) loop
        v_lines := v_lines || (private.slack_escape(v_change ->> 'column') || ': '
                               || private.slack_escape(v_change ->> 'old_text') || ' → '
                               || private.slack_escape(v_change ->> 'new_text'));
      end loop;
      return v_who || ' updated ' || v_item || ' on *' || v_board || '*' || E'\n'
        || array_to_string(array(select '• ' || l from unnest(v_lines) l), E'\n');
    else
      return 'Flow is connected to *' || v_board || '*. Updates from this board will appear here.';
  end case;
end;
$$;

-- Sends one delivery attempt. pg_net sends it after the transaction commits.
create or replace function private.send_delivery(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_delivery public.webhook_deliveries;
  v_hook public.webhooks;
  v_body jsonb;
  v_ts text := extract(epoch from now())::bigint::text;
  v_request bigint;
begin
  select * into v_delivery from public.webhook_deliveries where id = p_id;
  select * into v_hook from public.webhooks where id = v_delivery.webhook_id;
  if v_hook.id is null or not v_hook.active then
    update public.webhook_deliveries set status = 'failed', response_body = 'Webhook switched off' where id = p_id;
    return;
  end if;
  if v_hook.kind = 'slack' then
    v_body := jsonb_build_object('text', private.slack_text(v_delivery.payload));
  else
    v_body := v_delivery.payload || jsonb_build_object('delivery_id', v_delivery.id);
  end if;
  select net.http_post(
    url := v_hook.url,
    body := v_body,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'User-Agent', 'Flow-Webhooks/1',
      'X-Flow-Event', v_delivery.event,
      'X-Flow-Delivery', v_delivery.id,
      'X-Flow-Timestamp', v_ts,
      -- HMAC-SHA256 of "<timestamp>.<body>" with the webhook's secret
      'X-Flow-Signature', 'sha256=' || encode(extensions.hmac(v_ts || '.' || v_body::text, v_hook.secret, 'sha256'), 'hex')
    ),
    timeout_milliseconds := 5000
  ) into v_request;
  update public.webhook_deliveries
  set status = 'sending', attempts = attempts + 1, request_id = v_request, sent_at = now()
  where id = p_id;
end;
$$;

-- Queues an event for every active webhook on the board that wants it, and sends it straight away.
create or replace function private.queue_webhook_event(p_board uuid, p_event text, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_hook record;
  v_id uuid;
begin
  for v_hook in select id from public.webhooks where board_id = p_board and active and p_event = any(events) loop
    insert into public.webhook_deliveries (webhook_id, board_id, event, payload)
    values (v_hook.id, p_board, p_event, p_payload)
    returning id into v_id;
    perform private.send_delivery(v_id);
  end loop;
end;
$$;

create or replace function private.webhook_base(p_board uuid, p_item public.items)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'occurred_at', now(),
    'board', (select jsonb_build_object('id', b.id, 'name', b.name) from public.boards b where b.id = p_board),
    'actor', (select jsonb_build_object('id', p.id, 'name', coalesce(p.full_name, p.email))
              from public.profiles p where p.id = (select auth.uid())),
    'automated', pg_trigger_depth() > 1,
    'item', private.api_item_json(p_item)
              || jsonb_build_object('group', (select g.title from public.groups g where g.id = p_item.group_id))
  );
$$;

create or replace function private.item_webhooks()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_event text;
  v_changes jsonb := '{}'::jsonb;
  v_values jsonb := '[]'::jsonb;
  v_key text;
  v_col public.board_columns;
begin
  if current_setting('flow.copying', true) = 'on'
     or not exists (select 1 from public.webhooks where board_id = new.board_id and active) then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.deleted_at is not null then return null; end if;
    v_event := 'item.created';
  elsif new.deleted_at is not null and old.deleted_at is null then
    v_event := 'item.deleted';
  elsif new.deleted_at is null and old.deleted_at is not null then
    v_event := 'item.restored';
  elsif new.deleted_at is not null then
    return null;
  else
    v_event := 'item.updated';
    if new.name is distinct from old.name then
      v_changes := v_changes || jsonb_build_object('name', jsonb_build_object('old', old.name, 'new', new.name));
    end if;
    if new.group_id is distinct from old.group_id then
      v_changes := v_changes || jsonb_build_object('group', jsonb_build_object(
        'old_id', old.group_id, 'new_id', new.group_id,
        'old', (select title from public.groups where id = old.group_id),
        'new', (select title from public.groups where id = new.group_id)));
    end if;
    if new.data is distinct from old.data then
      for v_key in
        select k from jsonb_object_keys(old.data) k union select k from jsonb_object_keys(new.data) k
      loop
        continue when (old.data -> v_key) is not distinct from (new.data -> v_key) or not private.is_uuid(v_key);
        select * into v_col from public.board_columns where id = v_key::uuid and board_id = new.board_id;
        continue when v_col.id is null;
        v_values := v_values || jsonb_build_object(
          'column_id', v_col.id, 'column', v_col.title, 'type', v_col.type,
          'old', old.data -> v_key, 'new', new.data -> v_key,
          'old_text', private.display_value(v_col, old.data -> v_key),
          'new_text', private.display_value(v_col, new.data -> v_key));
      end loop;
      if jsonb_array_length(v_values) > 0 then
        v_changes := v_changes || jsonb_build_object('values', v_values);
      end if;
    end if;
    if v_changes = '{}'::jsonb then
      return null;
    end if;
  end if;

  perform private.queue_webhook_event(
    new.board_id, v_event,
    private.webhook_base(new.board_id, new) || jsonb_build_object('event', v_event)
      || case when v_event = 'item.updated' then jsonb_build_object('changes', v_changes) else '{}'::jsonb end
  );
  return null;
end;
$$;

create trigger items_webhooks
  after insert or update of name, group_id, data, deleted_at on public.items
  for each row execute function private.item_webhooks();

create or replace function private.update_webhooks()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_item public.items;
begin
  if not exists (select 1 from public.webhooks where board_id = new.board_id and active) then
    return null;
  end if;
  select * into v_item from public.items where id = new.item_id;
  perform private.queue_webhook_event(
    new.board_id, 'update.created',
    private.webhook_base(new.board_id, v_item)
      || jsonb_build_object(
        'event', 'update.created',
        'actor', (select jsonb_build_object('id', p.id, 'name', coalesce(p.full_name, p.email))
                  from public.profiles p where p.id = new.author_id),
        'update', jsonb_build_object('id', new.id, 'body', new.body, 'created_at', new.created_at))
  );
  return null;
end;
$$;

create trigger item_updates_webhooks
  after insert on public.item_updates
  for each row execute function private.update_webhooks();

-- Records what came back from sent deliveries, retries failures with backoff, and sends
-- anything due. Run every minute by pg_cron.
create or replace function private.process_webhooks()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
  v_ok boolean;
  -- minutes to wait before attempts 2 to 6
  v_backoff integer[] := array[1, 5, 30, 120, 360];
begin
  for v_row in
    select d.id, d.webhook_id, d.attempts, d.sent_at, r.status_code, r.timed_out, r.error_msg, r.content, r.id as response_id
    from public.webhook_deliveries d
    left join net._http_response r on r.id = d.request_id
    where d.status = 'sending'
    for update of d skip locked
  loop
    if v_row.response_id is null then
      -- No answer yet; give up on this attempt after ten minutes.
      continue when v_row.sent_at > now() - interval '10 minutes';
    end if;
    v_ok := v_row.status_code between 200 and 299;
    if v_ok then
      update public.webhook_deliveries
      set status = 'delivered', delivered_at = now(), response_status = v_row.status_code,
          response_body = left(v_row.content, 500)
      where id = v_row.id;
      update public.webhooks set failures = 0 where id = v_row.webhook_id and failures <> 0;
    else
      update public.webhook_deliveries
      set status = case when v_row.attempts >= 6 then 'failed' else 'pending' end,
          next_attempt_at = now() + make_interval(mins => v_backoff[least(v_row.attempts, 5)]),
          response_status = v_row.status_code,
          response_body = left(coalesce(v_row.error_msg,
                                        case when v_row.timed_out then 'Timed out' end,
                                        v_row.content,
                                        case when v_row.response_id is null then 'No response' end), 500)
      where id = v_row.id;
      if v_row.attempts >= 6 then
        update public.webhooks set failures = failures + 1, active = failures + 1 < 15 where id = v_row.webhook_id;
      end if;
    end if;
  end loop;

  for v_row in
    select d.id from public.webhook_deliveries d
    where d.status = 'pending' and d.next_attempt_at <= now()
    order by d.next_attempt_at
    limit 200
    for update skip locked
  loop
    perform private.send_delivery(v_row.id);
  end loop;

  delete from public.webhook_deliveries where created_at < now() - interval '14 days';
end;
$$;

select cron.schedule('flow-webhooks', '* * * * *', 'select private.process_webhooks()');

-- Sends a test event to one webhook (board managers).
create or replace function public.test_webhook(p_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_hook public.webhooks;
  v_id uuid;
begin
  select * into v_hook from public.webhooks where id = p_id;
  if v_hook.id is null or not private.can_manage_board(v_hook.board_id) then
    raise exception 'not_found';
  end if;
  if not v_hook.active then
    raise exception 'inactive';
  end if;
  insert into public.webhook_deliveries (webhook_id, board_id, event, payload)
  values (v_hook.id, v_hook.board_id, 'ping', jsonb_build_object(
    'event', 'ping',
    'occurred_at', now(),
    'board', (select jsonb_build_object('id', b.id, 'name', b.name) from public.boards b where b.id = v_hook.board_id),
    'actor', (select jsonb_build_object('id', p.id, 'name', coalesce(p.full_name, p.email))
              from public.profiles p where p.id = (select auth.uid()))
  ))
  returning id into v_id;
  perform private.send_delivery(v_id);
  return v_id;
end;
$$;

-- Sends a delivery again (board managers).
create or replace function public.redeliver_webhook(p_delivery uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old public.webhook_deliveries;
  v_id uuid;
begin
  select * into v_old from public.webhook_deliveries where id = p_delivery;
  if v_old.id is null or not private.can_manage_board(v_old.board_id) then
    raise exception 'not_found';
  end if;
  if not exists (select 1 from public.webhooks where id = v_old.webhook_id and active) then
    raise exception 'inactive';
  end if;
  insert into public.webhook_deliveries (webhook_id, board_id, event, payload)
  values (v_old.webhook_id, v_old.board_id, v_old.event, v_old.payload)
  returning id into v_id;
  perform private.send_delivery(v_id);
  return v_id;
end;
$$;

revoke execute on function public.test_webhook(uuid) from public, anon;
revoke execute on function public.redeliver_webhook(uuid) from public, anon;
grant execute on function public.test_webhook(uuid) to authenticated;
grant execute on function public.redeliver_webhook(uuid) to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'private.api_user(text)', 'private.api_board_access(uuid, uuid, boolean)', 'private.api_item_json(public.items)',
    'private.api_value(public.board_columns, jsonb)', 'private.api_values(uuid, jsonb, jsonb)',
    'private.api_live_item(uuid)', 'private.display_value(public.board_columns, jsonb)',
    'private.slack_text(jsonb)', 'private.send_delivery(uuid)', 'private.queue_webhook_event(uuid, text, jsonb)',
    'private.webhook_base(uuid, public.items)', 'private.item_webhooks()', 'private.update_webhooks()',
    'private.process_webhooks()', 'private.webhook_reset_failures()'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;
