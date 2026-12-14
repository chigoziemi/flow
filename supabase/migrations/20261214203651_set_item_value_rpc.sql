-- Updates one cell of an item without overwriting the others.
-- Security invoker: the items RLS policy still decides who may write.
create or replace function public.set_item_value(p_item_id uuid, p_column_id uuid, p_value jsonb)
returns void language sql security invoker set search_path = '' as $$
  update public.items
  set data = case
    when p_value is null or p_value = 'null'::jsonb then data - p_column_id::text
    else jsonb_set(data, array[p_column_id::text], p_value, true)
  end
  where id = p_item_id;
$$;

-- Deleting a column also clears its values from every item on the board.
create or replace function public.delete_column(p_column_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_board uuid;
begin
  delete from public.board_columns where id = p_column_id returning board_id into v_board;
  if v_board is not null then
    update public.items set data = data - p_column_id::text
    where board_id = v_board and data ? p_column_id::text;
  end if;
end;
$$;

revoke execute on function public.set_item_value(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.delete_column(uuid) from public, anon;
grant execute on function public.set_item_value(uuid, uuid, jsonb) to authenticated;
grant execute on function public.delete_column(uuid) to authenticated;
