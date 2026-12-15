-- Phase 8, step 1: a view-only workspace role. Added on its own because a new
-- enum value can't be used in the same transaction that adds it.
alter type public.workspace_role add value if not exists 'viewer';
