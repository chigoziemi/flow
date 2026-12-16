-- A board can have up to 10 integrations (the dialog says so; this makes it true).
drop policy "webhooks: managers add" on public.webhooks;
create policy "webhooks: managers add" on public.webhooks for insert to authenticated
  with check (
    private.can_manage_board(board_id)
    and (select count(*) from public.webhooks w where w.board_id = webhooks.board_id) < 10
  );
