-- ============ Phase 11: time and planning ============
-- Personal reminders on items, items that repeat, and saved Timeline baselines.
-- (The Workload view needs no tables: its settings live in boards.view_settings.)

-- ---------- Reminders ----------
-- Each person's own reminders. When one is due, a cron job turns it into a bell notification.
create table public.item_reminders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  remind_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 200),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index item_reminders_due_idx on public.item_reminders(remind_at) where sent_at is null;
create index item_reminders_item_idx on public.item_reminders(item_id);
create index item_reminders_user_idx on public.item_reminders(user_id);

alter table public.item_reminders enable row level security;
-- Anyone who can open the board (viewers too) can remind themselves about an item.
create policy "item_reminders: own, select" on public.item_reminders for select to authenticated
  using (user_id = (select auth.uid()));
create policy "item_reminders: own, insert" on public.item_reminders for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.can_access_board((select i.board_id from public.items i where i.id = item_id))
    and (select count(*) from public.item_reminders r where r.user_id = (select auth.uid()) and r.sent_at is null) < 200
  );
create policy "item_reminders: own, delete" on public.item_reminders for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, insert, delete on public.item_reminders to authenticated;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('mention', 'assigned', 'invited', 'automation', 'reminder'));

-- Sends due reminders as notifications. Skips items that were trashed or that the person can
-- no longer open; those reminders are marked sent so they don't come back.
create or replace function private.send_reminders()
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select rem.id, rem.user_id, rem.note, i.id as item_id, i.board_id, i.deleted_at, b.workspace_id,
           b.deleted_at as board_deleted
    from public.item_reminders rem
    join public.items i on i.id = rem.item_id
    join public.boards b on b.id = i.board_id
    where rem.sent_at is null and rem.remind_at <= now()
    order by rem.remind_at
    limit 1000
    for update of rem skip locked
  loop
    if r.deleted_at is null and r.board_deleted is null and private.user_can_access_board(r.user_id, r.board_id) then
      insert into public.notifications (user_id, actor_id, kind, workspace_id, board_id, item_id, message)
      values (r.user_id, null, 'reminder', r.workspace_id, r.board_id, r.item_id,
              left(coalesce(nullif(btrim(r.note), ''), 'Reminder'), 300));
    end if;
    update public.item_reminders set sent_at = now() where id = r.id;
  end loop;
  delete from public.item_reminders where sent_at < now() - interval '30 days';
end;
$$;

-- ---------- Repeating items ----------
-- One rule per item. On each due date a copy of the item is added to the top of its group,
-- with statuses, checkboxes, files and time logs cleared and the chosen date column set to that day.
create table public.item_recurrences (
  item_id uuid primary key references public.items(id) on delete cascade,
  board_id uuid not null references public.boards(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  freq text not null check (freq in ('daily', 'weekdays', 'weekly', 'monthly')),
  every smallint not null default 1 check (every between 1 and 12),
  date_column uuid references public.board_columns(id) on delete set null,
  next_on date not null,
  last_run_on date,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index item_recurrences_board_idx on public.item_recurrences(board_id);
create index item_recurrences_next_idx on public.item_recurrences(next_on);
create index item_recurrences_created_by_idx on public.item_recurrences(created_by);
create index item_recurrences_date_column_idx on public.item_recurrences(date_column);

-- board_id always matches the item's board.
create or replace function private.recurrence_board()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select board_id into new.board_id from public.items where id = new.item_id;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    new.created_by := old.created_by;
  end if;
  return new;
end;
$$;
create trigger item_recurrences_board before insert or update on public.item_recurrences
  for each row execute function private.recurrence_board();

alter table public.item_recurrences enable row level security;
create policy "item_recurrences: board read" on public.item_recurrences for select to authenticated
  using (private.can_access_board(board_id));
create policy "item_recurrences: board edit" on public.item_recurrences for insert to authenticated
  with check (private.can_edit_board((select i.board_id from public.items i where i.id = item_id)) and created_by = (select auth.uid()));
create policy "item_recurrences: board edit, update" on public.item_recurrences for update to authenticated
  using (private.can_edit_board(board_id)) with check (private.can_edit_board(board_id));
create policy "item_recurrences: board edit, delete" on public.item_recurrences for delete to authenticated
  using (private.can_edit_board(board_id));
grant select, delete on public.item_recurrences to authenticated;
grant insert (item_id, freq, every, date_column, next_on) on public.item_recurrences to authenticated;
grant update (freq, every, date_column, next_on) on public.item_recurrences to authenticated;

-- The date after `d` for a rule.
create or replace function private.next_occurrence(d date, freq text, every int)
returns date language sql immutable set search_path = '' as $$
  select case freq
    when 'daily' then d + every
    when 'weekdays' then d + case extract(isodow from d)::int when 5 then 3 when 6 then 2 else 1 end
    when 'weekly' then d + 7 * every
    else (d + make_interval(months => every))::date
  end;
$$;

create or replace function private.run_recurrences()
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.item_recurrences;
  v_item public.items;
  v_data jsonb;
  v_pos double precision;
  v_next date;
  v_skip text[];
begin
  for r in
    select * from public.item_recurrences where next_on <= current_date order by next_on limit 500
    for update skip locked
  loop
    begin
      select * into v_item from public.items where id = r.item_id;
      -- Pause quietly while the item is in the trash, the board is archived, or the person who
      -- set it up has lost edit access.
      if v_item.deleted_at is null
         and not exists (select 1 from public.groups g where g.id = v_item.group_id and g.deleted_at is not null)
         and exists (select 1 from public.boards b where b.id = v_item.board_id and b.deleted_at is null and b.archived_at is null)
         and r.created_by is not null
         and private.user_board_access(r.created_by, v_item.board_id) = 'edit' then
        select coalesce(array_agg(c.id::text), '{}') into v_skip from public.board_columns c
        where c.board_id = v_item.board_id and c.type in ('status', 'checkbox', 'file', 'time');
        v_data := v_item.data - v_skip;
        if r.date_column is not null then
          v_data := v_data || jsonb_build_object(r.date_column::text,
            case (select c.type from public.board_columns c where c.id = r.date_column)
              when 'timeline' then jsonb_build_object('from', to_char(r.next_on, 'YYYY-MM-DD'), 'to', to_char(r.next_on, 'YYYY-MM-DD'))
              else to_jsonb(to_char(r.next_on, 'YYYY-MM-DD'))
            end);
        end if;
        select coalesce(min(position), 1) - 1 into v_pos from public.items
        where group_id = v_item.group_id and deleted_at is null;
        insert into public.items (board_id, group_id, parent_id, name, position, data, created_by)
        values (v_item.board_id, v_item.group_id, v_item.parent_id, v_item.name, v_pos, v_data, r.created_by);
      end if;
      -- Move on to the first date after today, so a long pause doesn't make a pile of copies.
      v_next := r.next_on;
      loop
        v_next := private.next_occurrence(v_next, r.freq, r.every);
        exit when v_next > current_date;
      end loop;
      update public.item_recurrences set next_on = v_next, last_run_on = current_date, last_error = null
      where item_id = r.item_id;
    exception when others then
      update public.item_recurrences
      set last_error = left(sqlerrm, 300), next_on = private.next_occurrence(r.next_on, r.freq, r.every)
      where item_id = r.item_id;
    end;
  end loop;
end;
$$;

-- ---------- Timeline baselines ----------
-- A saved copy of every item's dates, to compare the plan with how things turned out.
-- `ranges` is {"<item id>": {"from": "YYYY-MM-DD", "to": "YYYY-MM-DD"}}.
create table public.board_baselines (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  column_id uuid not null references public.board_columns(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  ranges jsonb not null default '{}'::jsonb check (jsonb_typeof(ranges) = 'object' and pg_column_size(ranges) < 500000),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index board_baselines_board_idx on public.board_baselines(board_id, created_at desc);
create index board_baselines_column_idx on public.board_baselines(column_id);
create index board_baselines_created_by_idx on public.board_baselines(created_by);

alter table public.board_baselines enable row level security;
create policy "board_baselines: board read" on public.board_baselines for select to authenticated
  using (private.can_access_board(board_id));
create policy "board_baselines: board edit, insert" on public.board_baselines for insert to authenticated
  with check (
    private.can_edit_board(board_id)
    and created_by = (select auth.uid())
    and exists (select 1 from public.board_columns c where c.id = column_id and c.board_id = board_baselines.board_id)
    and (select count(*) from public.board_baselines x where x.board_id = board_baselines.board_id) < 20
  );
create policy "board_baselines: board edit, delete" on public.board_baselines for delete to authenticated
  using (private.can_edit_board(board_id));
grant select, delete on public.board_baselines to authenticated;
grant insert (board_id, column_id, name, ranges) on public.board_baselines to authenticated;

alter publication supabase_realtime add table public.board_baselines, public.item_recurrences;

-- ---------- Schedules ----------
select cron.schedule('flow-reminders', '* * * * *', 'select private.send_reminders()');
select cron.schedule('flow-recurrences', '15 * * * *', 'select private.run_recurrences()');

revoke execute on function private.send_reminders(), private.run_recurrences(),
  private.next_occurrence(date, text, int), private.recurrence_board() from public, anon, authenticated;
