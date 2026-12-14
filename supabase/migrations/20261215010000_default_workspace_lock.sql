-- Two requests on a first visit (layout + page) could both see "no workspace"
-- and each create one. Serialise per user with a transaction-scoped lock; the
-- check after the lock sees the other request's committed workspace.
create or replace function public.ensure_default_workspace()
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_ws uuid;
begin
  if v_uid is null then
    return null;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ensure_default_workspace:' || v_uid::text, 0));

  select m.workspace_id into v_ws from public.workspace_members m
  where m.user_id = v_uid order by m.created_at limit 1;

  if v_ws is null then
    insert into public.workspaces (name) values ('Main workspace') returning id into v_ws;
    perform public.create_board(v_ws, 'My first board');
  end if;
  return v_ws;
end;
$$;

revoke execute on function public.ensure_default_workspace() from public, anon;
grant execute on function public.ensure_default_workspace() to authenticated;
