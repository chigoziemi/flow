-- Keep RLS helpers and trigger functions out of the API-exposed public schema.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
alter function public.is_workspace_member(uuid) set schema private;
alter function public.has_workspace_role(uuid, public.workspace_role[]) set schema private;
alter function public.can_access_board(uuid) set schema private;
alter function public.shares_workspace_with(uuid) set schema private;
alter function public.handle_new_user() set schema private;
alter function public.handle_new_workspace() set schema private;
alter function public.touch_updated_at() set schema private;
