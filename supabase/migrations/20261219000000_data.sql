-- ============ Phase 7: formula, connect, mirror and time tracking columns ============
-- formula: computed in the app from settings.formula (column references are {column-id}); no stored value
-- connect: ["item-id", …] on the board in settings.board_id
-- mirror:  shows settings.column of the items linked through the connect column settings.connect; no stored value
-- time:    {"total": seconds, "since": "ISO time the timer started" | absent}
alter table public.board_columns drop constraint board_columns_type_check;
alter table public.board_columns add constraint board_columns_type_check
  check (type in ('status', 'person', 'date', 'text', 'number', 'checkbox', 'timeline', 'file', 'email', 'link',
                  'formula', 'connect', 'mirror', 'time'));

-- Duplicating a board now also points formulas and mirrors at the copied columns.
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
  select (v_map ->> id::text)::uuid, v_new, title, type, private.remap_ids(settings, v_map), width, position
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
