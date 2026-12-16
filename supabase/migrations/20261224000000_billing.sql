-- ============ Phase 12: billing and plans ============
-- Each workspace is on Free, Pro or Business. Stripe is the source of truth: the app writes
-- workspace_billing with the service role after checkout, and the Stripe webhook keeps it current.
--   Free      every feature, up to 3 members and 5 boards
--   Pro       no limits
--   Business  Pro, plus the REST API, webhooks and Slack, and the audit log

-- ---------- Billing state ----------
create table public.workspace_billing (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  billing_interval text check (billing_interval in ('month', 'year')),
  -- Stripe's subscription status: active, trialing, past_due, canceled, incomplete, unpaid…
  status text,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  seats integer,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  -- Who started the last change from the app (null when Stripe's webhook made it).
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index workspace_billing_updated_by_idx on public.workspace_billing(updated_by);

alter table public.workspace_billing enable row level security;
create policy "workspace_billing: members read" on public.workspace_billing for select to authenticated
  using (exists (select 1 from public.workspace_members m
                 where m.workspace_id = workspace_billing.workspace_id and m.user_id = (select auth.uid())));
-- Everyone in the workspace can see the plan; only the server (service role) changes it.
grant select (workspace_id, plan, billing_interval, status, seats, current_period_end, cancel_at_period_end, updated_at)
  on public.workspace_billing to authenticated;
grant select, insert, update, delete on public.workspace_billing to service_role;

-- The plan a workspace actually has: paid plans count while Stripe says the subscription is
-- active, trialing or past due (a grace period while a card is retried).
create or replace function private.workspace_plan(p_workspace uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select plan from public.workspace_billing
    where workspace_id = p_workspace and plan <> 'free' and status in ('active', 'trialing', 'past_due')
  ), 'free');
$$;
revoke execute on function private.workspace_plan(uuid) from public, anon;
grant execute on function private.workspace_plan(uuid) to authenticated, service_role;

create or replace function private.free_limit(p_what text)
returns integer language sql immutable set search_path = '' as $$
  select case p_what when 'members' then 3 when 'boards' then 5 end;
$$;

-- Plan and usage for the billing page and limit messages (members of the workspace only).
create or replace function public.workspace_usage(p_workspace uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_plan text := private.workspace_plan(p_workspace);
  v_bill public.workspace_billing;
begin
  if not exists (select 1 from public.workspace_members where workspace_id = p_workspace and user_id = (select auth.uid())) then
    raise exception 'not_found';
  end if;
  select * into v_bill from public.workspace_billing where workspace_id = p_workspace;
  return jsonb_build_object(
    'plan', v_plan,
    'members', (select count(*) from public.workspace_members where workspace_id = p_workspace),
    'boards', (select count(*) from public.boards where workspace_id = p_workspace and deleted_at is null),
    'max_members', case when v_plan = 'free' then private.free_limit('members') end,
    'max_boards', case when v_plan = 'free' then private.free_limit('boards') end,
    'status', v_bill.status,
    'interval', v_bill.billing_interval,
    'seats', v_bill.seats,
    'current_period_end', v_bill.current_period_end,
    'cancel_at_period_end', coalesce(v_bill.cancel_at_period_end, false),
    'subscribed', v_bill.stripe_subscription_id is not null and coalesce(v_bill.status, '') not in ('canceled', 'incomplete_expired')
  );
end;
$$;
revoke execute on function public.workspace_usage(uuid) from public, anon;
grant execute on function public.workspace_usage(uuid) to authenticated, service_role;

-- ---------- Free plan limits ----------
-- Boards in the trash don't count; archived ones do. Restoring a board from the trash counts as adding one.
create or replace function private.check_board_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and not (old.deleted_at is not null and new.deleted_at is null) then
    return new;
  end if;
  if new.deleted_at is null and private.workspace_plan(new.workspace_id) = 'free'
     and (select count(*) from public.boards where workspace_id = new.workspace_id and deleted_at is null and id <> new.id)
         >= private.free_limit('boards') then
    raise exception 'plan_limit_boards' using hint = 'Free workspaces can have up to 5 boards.';
  end if;
  return new;
end;
$$;
create trigger boards_plan_limit before insert or update of deleted_at on public.boards
  for each row execute function private.check_board_limit();

create or replace function private.check_member_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.workspace_plan(new.workspace_id) = 'free'
     and (select count(*) from public.workspace_members where workspace_id = new.workspace_id) >= private.free_limit('members') then
    raise exception 'plan_limit_members' using hint = 'Free workspaces can have up to 3 members.';
  end if;
  return new;
end;
$$;
create trigger workspace_members_plan_limit before insert on public.workspace_members
  for each row execute function private.check_member_limit();

-- ---------- Business: API, webhooks and Slack ----------
-- Every /api/v1 call checks board access here, so this one change gates the whole API.
create or replace function private.api_board_access(p_user uuid, p_board uuid, p_edit boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_access text := private.user_board_access(p_user, p_board);
begin
  if v_access is null then
    raise exception 'not_found';
  end if;
  if private.workspace_plan(private.board_workspace(p_board)) <> 'business' then
    raise exception 'plan_required';
  end if;
  if p_edit and v_access <> 'edit' then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- GET /boards lists boards in Business workspaces only.
do $$
declare
  v_def text;
begin
  select pg_get_functiondef('public.api_boards(text)'::regprocedure) into v_def;
  if position('and private.user_board_access(v_user, b.id) is not null' in v_def) = 0 then
    raise exception 'api_boards changed; update this migration';
  end if;
  v_def := replace(v_def, 'and private.user_board_access(v_user, b.id) is not null',
    'and private.user_board_access(v_user, b.id) is not null
      and private.workspace_plan(b.workspace_id) = ''business''');
  execute v_def;
end $$;

drop policy "webhooks: managers add" on public.webhooks;
create policy "webhooks: managers add" on public.webhooks for insert to authenticated
  with check (
    private.can_manage_board(board_id)
    and private.workspace_plan(private.board_workspace(board_id)) = 'business'
    and (select count(*) from public.webhooks w where w.board_id = webhooks.board_id) < 10
  );

-- Events on boards outside Business workspaces aren't sent (after a downgrade, hooks go quiet).
do $$
declare
  v_def text;
  v_fn text;
begin
  select pg_get_functiondef('private.queue_webhook_event(uuid, text, jsonb)'::regprocedure) into v_def;
  if position('for v_hook in select id from public.webhooks' in v_def) = 0 then
    raise exception 'queue_webhook_event changed; update this migration';
  end if;
  v_def := replace(v_def, 'for v_hook in select id from public.webhooks',
    'if private.workspace_plan(private.board_workspace(p_board)) <> ''business'' then
    return;
  end if;
  for v_hook in select id from public.webhooks');
  execute v_def;

  foreach v_fn in array array['public.test_webhook(uuid)', 'public.redeliver_webhook(uuid)'] loop
    select pg_get_functiondef(v_fn::regprocedure) into v_def;
    if position('perform private.send_delivery(v_id);' in v_def) = 0 then
      raise exception 'webhook function changed; update this migration';
    end if;
    v_def := replace(v_def, 'perform private.send_delivery(v_id);',
      'if private.workspace_plan(private.board_workspace(
       (select board_id from public.webhook_deliveries where id = v_id))) <> ''business'' then
    raise exception ''plan_required'';
  end if;
  perform private.send_delivery(v_id);');
    execute v_def;
  end loop;
end $$;

-- ---------- Audit log ----------
-- Recorded on every plan; owners and admins of Business workspaces can read it.
create table public.workspace_audit (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  board_id uuid,
  subject text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index workspace_audit_workspace_idx on public.workspace_audit(workspace_id, created_at desc);
create index workspace_audit_actor_idx on public.workspace_audit(actor_id);

alter table public.workspace_audit enable row level security;
create policy "workspace_audit: business admins read" on public.workspace_audit for select to authenticated
  using (
    exists (select 1 from public.workspace_members m
            where m.workspace_id = workspace_audit.workspace_id and m.user_id = (select auth.uid())
              and m.role in ('owner', 'admin'))
    and private.workspace_plan(workspace_id) = 'business'
  );
grant select on public.workspace_audit to authenticated;

-- Writes one entry, unless the workspace itself is being deleted (cascades skip the log).
create or replace function private.audit(p_workspace uuid, p_action text, p_board uuid, p_subject text,
                                         p_details jsonb default '{}'::jsonb, p_actor uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := coalesce(p_actor, (select auth.uid()));
begin
  if p_workspace is null or not exists (select 1 from public.workspaces where id = p_workspace) then
    return;
  end if;
  insert into public.workspace_audit (workspace_id, actor_id, action, board_id, subject, details)
  values (p_workspace, case when exists (select 1 from public.profiles where id = v_actor) then v_actor end,
          p_action, p_board, left(p_subject, 300), coalesce(p_details, '{}'::jsonb));
end;
$$;

create or replace function private.person_label(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(full_name), ''), email, 'Someone') from public.profiles where id = p_user;
$$;

create or replace function private.audit_members()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.audit(new.workspace_id, 'member.added', null, private.person_label(new.user_id),
                          jsonb_build_object('role', new.role));
  elsif tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      perform private.audit(new.workspace_id, 'member.role_changed', null, private.person_label(new.user_id),
                            jsonb_build_object('from', old.role, 'to', new.role));
    end if;
  else
    perform private.audit(old.workspace_id, 'member.removed', null, private.person_label(old.user_id));
  end if;
  return null;
end;
$$;
create trigger workspace_members_audit after insert or update of role or delete on public.workspace_members
  for each row execute function private.audit_members();

create or replace function private.audit_guests()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_board public.boards;
begin
  select * into v_board from public.boards where id = coalesce(new.board_id, old.board_id);
  if v_board.id is null then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform private.audit(v_board.workspace_id, 'guest.added', v_board.id, private.person_label(new.user_id),
                          jsonb_build_object('board', v_board.name, 'can_edit', new.can_edit));
  elsif tg_op = 'UPDATE' then
    if new.can_edit is distinct from old.can_edit then
      perform private.audit(v_board.workspace_id, 'guest.access_changed', v_board.id, private.person_label(new.user_id),
                            jsonb_build_object('board', v_board.name, 'can_edit', new.can_edit));
    end if;
  else
    perform private.audit(v_board.workspace_id, 'guest.removed', v_board.id, private.person_label(old.user_id),
                          jsonb_build_object('board', v_board.name));
  end if;
  return null;
end;
$$;
create trigger board_guests_audit after insert or update of can_edit or delete on public.board_guests
  for each row execute function private.audit_guests();

create or replace function private.audit_boards()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.audit(new.workspace_id, 'board.created', new.id, new.name);
  elsif tg_op = 'DELETE' then
    perform private.audit(old.workspace_id, 'board.deleted', old.id, old.name);
  else
    if new.name is distinct from old.name then
      perform private.audit(new.workspace_id, 'board.renamed', new.id, new.name, jsonb_build_object('from', old.name));
    end if;
    if (new.archived_at is null) <> (old.archived_at is null) then
      perform private.audit(new.workspace_id, case when new.archived_at is null then 'board.unarchived' else 'board.archived' end, new.id, new.name);
    end if;
    if new.private is distinct from old.private then
      perform private.audit(new.workspace_id, case when new.private then 'board.made_private' else 'board.made_shared' end, new.id, new.name);
    end if;
    if (new.deleted_at is null) <> (old.deleted_at is null) then
      perform private.audit(new.workspace_id, case when new.deleted_at is null then 'board.restored' else 'board.trashed' end, new.id, new.name);
    end if;
  end if;
  return null;
end;
$$;
create trigger boards_audit after insert or update of name, archived_at, private, deleted_at or delete on public.boards
  for each row execute function private.audit_boards();

create or replace function private.audit_workspaces()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.name is distinct from old.name then
    perform private.audit(new.id, 'workspace.renamed', null, new.name, jsonb_build_object('from', old.name));
  end if;
  return null;
end;
$$;
create trigger workspaces_audit after update of name on public.workspaces
  for each row execute function private.audit_workspaces();

-- Integrations: the kind and board only (Slack addresses are secrets).
create or replace function private.audit_webhooks()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row public.webhooks := case when tg_op = 'DELETE' then old else new end;
  v_board public.boards;
begin
  select * into v_board from public.boards where id = v_row.board_id;
  if v_board.id is null then
    return null;
  end if;
  perform private.audit(v_board.workspace_id,
    case when tg_op = 'DELETE' then 'integration.removed' else 'integration.added' end,
    v_board.id, case v_row.kind when 'slack' then 'Slack' else 'Webhook' end,
    jsonb_build_object('board', v_board.name));
  return null;
end;
$$;
create trigger webhooks_audit after insert or delete on public.webhooks
  for each row execute function private.audit_webhooks();

create or replace function private.audit_billing()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.plan is distinct from old.plan or new.status is distinct from old.status
     or new.billing_interval is distinct from old.billing_interval
     or new.cancel_at_period_end is distinct from old.cancel_at_period_end then
    if new.plan = 'free' and new.status is null then
      return null; -- just a customer record being created
    end if;
    perform private.audit(new.workspace_id, 'billing.changed', null,
      initcap(new.plan),
      jsonb_build_object('plan', new.plan, 'interval', new.billing_interval, 'status', new.status,
                         'cancel_at_period_end', new.cancel_at_period_end),
      new.updated_by);
  end if;
  return null;
end;
$$;
create trigger workspace_billing_audit after insert or update on public.workspace_billing
  for each row execute function private.audit_billing();

select cron.schedule('flow-audit-retention', '30 3 * * *',
  $$delete from public.workspace_audit where created_at < now() - interval '1 year'$$);

revoke execute on function
  private.free_limit(text), private.check_board_limit(), private.check_member_limit(),
  private.audit(uuid, text, uuid, text, jsonb, uuid), private.person_label(uuid),
  private.audit_members(), private.audit_guests(), private.audit_boards(), private.audit_workspaces(),
  private.audit_webhooks(), private.audit_billing()
from public, anon, authenticated;
