-- ============ Phase 10: polish ============
-- The Home page's "Getting started" checklist: which first steps the signed-in person has
-- taken, and whether they've put the checklist away.

alter table public.profiles add column if not exists onboarding_dismissed_at timestamptz;
grant update (onboarding_dismissed_at) on public.profiles to authenticated;

create index if not exists items_created_by_idx on public.items(created_by);
create index if not exists boards_created_by_idx on public.boards(created_by);
create index if not exists automations_created_by_idx on public.automations(created_by);

-- Security invoker: row-level security still decides what each check can see.
create or replace function public.onboarding_status()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    -- Starter items arrive in the same transaction as their board, so they share its created_at.
    'item', exists (select 1 from public.items i join public.boards b on b.id = i.board_id where i.created_by = (select auth.uid()) and i.deleted_at is null and i.created_at > b.created_at),
    'board', (select count(*) from public.boards where created_by = (select auth.uid())) >= 2,
    'invite', exists (
      select 1 from public.workspace_members m
      where m.user_id <> (select auth.uid())
        and m.workspace_id in (select workspace_id from public.workspace_members
                               where user_id = (select auth.uid()) and role in ('owner', 'admin'))
    ) or exists (select 1 from public.board_guests where invited_by = (select auth.uid())),
    'update', exists (select 1 from public.item_updates where author_id = (select auth.uid())),
    'automation', exists (select 1 from public.automations where created_by = (select auth.uid()))
  );
$$;
revoke execute on function public.onboarding_status() from public, anon;
grant execute on function public.onboarding_status() to authenticated;
