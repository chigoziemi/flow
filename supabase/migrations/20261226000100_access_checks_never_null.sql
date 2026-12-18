-- Access checks return false, never null, for people without access. In a policy null already
-- means no, but in plpgsql `if not <null>` doesn't fire, so functions that check with
-- `if not private.can_…(…) then raise` (trash_items, trash_group, restore_trash, purge_trash,
-- and the doc functions) let them through.
create or replace function private.can_edit_board(b uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(private.user_board_access((select auth.uid()), b) = 'edit', false); $$;

create or replace function private.can_edit_doc(d uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce(private.user_doc_access((select auth.uid()), d) = 'edit', false); $$;

create or replace function private.can_see_trash(t public.trash)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(case
    when t.kind in ('board', 'doc') then
      t.deleted_by = (select auth.uid())
      or private.has_workspace_role(t.workspace_id, array['owner', 'admin']::public.workspace_role[])
    else private.can_access_board(t.board_id)
  end, false);
$$;

create or replace function private.can_restore_trash(t public.trash)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(case
    when t.kind in ('board', 'doc') then
      (t.deleted_by = (select auth.uid()) and private.is_workspace_member(t.workspace_id)
        and not private.has_workspace_role(t.workspace_id, array['viewer']::public.workspace_role[]))
      or private.has_workspace_role(t.workspace_id, array['owner', 'admin']::public.workspace_role[])
    else private.can_edit_board(t.board_id)
  end, false);
$$;
