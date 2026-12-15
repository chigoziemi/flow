-- The boards read policy must judge the row from its own columns: inside an
-- "insert ... returning" (create_board) the new board isn't visible to a lookup
-- by id yet, so private.can_access_board(id) refused every new board.
drop policy "boards: read with access" on public.boards;
create policy "boards: read with access" on public.boards for select to authenticated
  using (
    deleted_at is null and (
      private.is_board_guest(id)
      or (
        private.is_workspace_member(workspace_id)
        and (
          not private
          or created_by = (select auth.uid())
          or private.has_workspace_role(workspace_id, array['owner', 'admin']::public.workspace_role[])
        )
      )
    )
  );
