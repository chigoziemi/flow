-- The per-person reminder limit and per-board baseline limit counted rows of the table being
-- inserted into from inside its own policy, which Postgres treats as infinite recursion.
-- Count through security-definer helpers instead.

create or replace function private.pending_reminders(p_user uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from public.item_reminders where user_id = p_user and sent_at is null;
$$;

create or replace function private.board_baseline_count(p_board uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from public.board_baselines where board_id = p_board;
$$;

revoke execute on function private.pending_reminders(uuid), private.board_baseline_count(uuid) from public, anon;
grant execute on function private.pending_reminders(uuid), private.board_baseline_count(uuid) to authenticated;

drop policy "item_reminders: own, insert" on public.item_reminders;
create policy "item_reminders: own, insert" on public.item_reminders for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and private.can_access_board((select i.board_id from public.items i where i.id = item_id))
    and private.pending_reminders((select auth.uid())) < 200
  );

drop policy "board_baselines: board edit, insert" on public.board_baselines;
create policy "board_baselines: board edit, insert" on public.board_baselines for insert to authenticated
  with check (
    private.can_edit_board(board_id)
    and created_by = (select auth.uid())
    and exists (select 1 from public.board_columns c where c.id = column_id and c.board_id = board_baselines.board_id)
    and private.board_baseline_count(board_id) < 20
  );
