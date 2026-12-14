grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.workspaces to authenticated;
grant select, delete on public.workspace_members to authenticated;
grant select, insert, update, delete on public.boards to authenticated;
grant select, insert, update, delete on public.board_columns to authenticated;
grant select, insert, update, delete on public.groups to authenticated;
grant select, insert, update, delete on public.items to authenticated;
revoke all on public.profiles, public.workspaces, public.workspace_members, public.boards,
  public.board_columns, public.groups, public.items from anon;
