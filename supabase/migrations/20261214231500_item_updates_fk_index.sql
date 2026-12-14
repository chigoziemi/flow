-- Covers the (item_id, board_id) foreign key to items.
create index if not exists item_updates_item_board_idx on public.item_updates(item_id, board_id);
