-- Mobile app groundwork: handing over a workspace, deleting your own account,
-- and push notifications through Expo.

-- ============ Keep shared work when a person leaves ============
-- Deleting a user used to delete every workspace they had ever created (even ones
-- now owned and used by others) and every comment they wrote. Both now stay.
alter table public.workspaces alter column created_by drop not null;
alter table public.workspaces drop constraint workspaces_created_by_fkey;
alter table public.workspaces add constraint workspaces_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

alter table public.item_updates alter column author_id drop not null;
alter table public.item_updates drop constraint item_updates_author_id_fkey;
alter table public.item_updates add constraint item_updates_author_id_fkey
  foreign key (author_id) references public.profiles(id) on delete set null;

-- ============ Handing a workspace to someone else ============
-- The owner makes an admin or member the owner and becomes an admin themselves.
create or replace function public.transfer_workspace_ownership(p_workspace uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_workspace_role(p_workspace, array['owner']::public.workspace_role[]) then
    raise exception 'not_allowed';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'already_owner';
  end if;
  update public.workspace_members set role = 'owner'
  where workspace_id = p_workspace and user_id = p_user and role in ('admin', 'member');
  if not found then
    raise exception 'not_eligible';
  end if;
  update public.workspace_members set role = 'admin'
  where workspace_id = p_workspace and user_id = (select auth.uid());
end;
$$;
revoke execute on function public.transfer_workspace_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_workspace_ownership(uuid, uuid) to authenticated;

-- ============ Deleting your own account ============
-- What deleting the caller's account would do:
--   blockers: workspaces they own that others use (hand them over first), and
--             workspaces that would be deleted but still have a paid plan running;
--   deletes:  workspaces where they are the only member, which go with the account.
create or replace function public.account_deletion_check()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then
    raise exception 'not_signed_in';
  end if;
  return jsonb_build_object(
    'blockers', coalesce((
      select jsonb_agg(jsonb_build_object('workspace_id', w.id, 'name', w.name, 'reason', x.reason) order by w.name)
      from public.workspaces w
      join public.workspace_members m on m.workspace_id = w.id and m.user_id = v_me
      cross join lateral (
        select case
          when m.role = 'owner' and exists (
            select 1 from public.workspace_members o where o.workspace_id = w.id and o.user_id <> v_me
          ) then 'shared'
          when not exists (
            select 1 from public.workspace_members o where o.workspace_id = w.id and o.user_id <> v_me
          ) and private.workspace_plan(w.id) <> 'free'
            and not coalesce((select b.cancel_at_period_end from public.workspace_billing b where b.workspace_id = w.id), false)
          then 'paid'
        end as reason
      ) x
      where x.reason is not null
    ), '[]'::jsonb),
    'deletes', coalesce((
      select jsonb_agg(jsonb_build_object('workspace_id', w.id, 'name', w.name) order by w.name)
      from public.workspaces w
      join public.workspace_members m on m.workspace_id = w.id and m.user_id = v_me
      where not exists (
        select 1 from public.workspace_members o where o.workspace_id = w.id and o.user_id <> v_me
      )
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.account_deletion_check() from public, anon;
grant execute on function public.account_deletion_check() to authenticated;

-- Deletes the caller's account. Only a session that signed in with the password in
-- the last five minutes may do this, so a stolen or reset-link session can't.
-- Returns the workspaces the person left, so the server can update paid seats.
create or replace function public.delete_my_account()
returns uuid[] language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_check jsonb;
  v_left uuid[];
begin
  if v_me is null then
    raise exception 'not_signed_in';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
    where a ->> 'method' = 'password'
      and (a ->> 'timestamp')::bigint >= extract(epoch from now())::bigint - 300
  ) then
    raise exception 'password_required';
  end if;

  v_check := public.account_deletion_check();
  if jsonb_array_length(v_check -> 'blockers') > 0 then
    raise exception 'account_blocked';
  end if;

  -- Workspaces only this person uses go with them.
  delete from public.workspaces
  where id in (select (d ->> 'workspace_id')::uuid from jsonb_array_elements(v_check -> 'deletes') d);

  -- Leave everything else while the profile still exists, so the audit log names them.
  select coalesce(array_agg(workspace_id), '{}') into v_left
  from public.workspace_members where user_id = v_me;
  delete from public.workspace_members where user_id = v_me;
  delete from public.board_guests where user_id = v_me;

  -- Sessions, identities, the profile, tokens and their own notifications cascade from here.
  delete from auth.users where id = v_me;
  return v_left;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ============ Push notifications ============
-- One row per phone. The app registers its Expo push token after sign-in and
-- removes it on sign-out. A phone that changes hands moves to the new account.
create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,200}\]$'),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens(user_id);

alter table public.push_tokens enable row level security;
create policy "push tokens: read own" on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy "push tokens: remove own" on public.push_tokens for delete to authenticated
  using (user_id = (select auth.uid()));
grant select, delete on public.push_tokens to authenticated;
revoke all on public.push_tokens from anon;

create or replace function public.register_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then
    raise exception 'not_signed_in';
  end if;
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, v_me, p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
  -- Keep the 10 most recently seen phones per person.
  delete from public.push_tokens
  where user_id = v_me and token not in (
    select token from public.push_tokens where user_id = v_me order by last_seen_at desc limit 10
  );
end;
$$;
revoke execute on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- Each request sent to Expo, kept until its answer has been read.
create table public.push_deliveries (
  id bigint generated always as identity primary key,
  request_id bigint not null,
  tokens text[] not null,
  created_at timestamptz not null default now()
);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from public, anon, authenticated;

-- The words on the lock screen; the same wording as the email digest.
create or replace function private.push_message(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', coalesce(b.name, w.name, 'Flow'),
    'body', left(
      case n.kind
        when 'mention' then coalesce(private.person_label(n.actor_id), 'Someone') || ' mentioned you on '
          || coalesce('“' || i.name || '”', 'an item')
        when 'assigned' then coalesce(private.person_label(n.actor_id), 'Someone') || ' assigned you to '
          || coalesce('“' || i.name || '”', 'an item')
        when 'invited' then coalesce(private.person_label(n.actor_id), 'Someone') || ' added you to '
          || case when n.board_id is not null then 'the “' || coalesce(b.name, 'shared') || '” board'
                  else coalesce('the “' || w.name || '” workspace', 'a workspace') end
        when 'automation' then coalesce(n.message, 'An automation flagged ' || coalesce('“' || i.name || '”', 'an item'))
        else coalesce(n.message, 'Something changed on ' || coalesce('“' || i.name || '”', 'an item'))
      end, 178),
    'data', jsonb_strip_nulls(jsonb_build_object(
      'notificationId', n.id, 'boardId', n.board_id, 'itemId', n.item_id, 'kind', n.kind))
  )
  from public.notifications n
  left join public.boards b on b.id = n.board_id
  left join public.workspaces w on w.id = n.workspace_id
  left join public.items i on i.id = n.item_id
  where n.id = p_id;
$$;

create or replace function private.send_push()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_tokens text[];
  v_msg jsonb;
  v_unread integer;
  v_request bigint;
begin
  select array_agg(token order by last_seen_at desc) into v_tokens
  from public.push_tokens where user_id = new.user_id;
  if v_tokens is null then
    return null;
  end if;

  v_msg := private.push_message(new.id);
  select count(*) into v_unread from public.notifications where user_id = new.user_id and read_at is null;

  select net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    body := (
      select jsonb_agg(v_msg || jsonb_build_object('to', t, 'sound', 'default', 'badge', v_unread, 'channelId', 'default'))
      from unnest(v_tokens) t
    ),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
    timeout_milliseconds := 5000
  ) into v_request;
  insert into public.push_deliveries (request_id, tokens) values (v_request, v_tokens);
  return null;
end;
$$;

create trigger notifications_send_push
  after insert on public.notifications
  for each row execute function private.send_push();

-- Reads Expo's answers: a phone that uninstalled the app or turned off notifications
-- comes back as DeviceNotRegistered, and its token is dropped.
create or replace function private.process_push()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
  v_ticket jsonb;
  v_i integer;
begin
  for v_row in
    select d.id, d.tokens, d.created_at, r.id as response_id, r.status_code, r.content
    from public.push_deliveries d
    left join net._http_response r on r.id = d.request_id
    for update of d skip locked
  loop
    if v_row.response_id is null then
      continue when v_row.created_at > now() - interval '10 minutes';
    elsif v_row.status_code = 200 then
      begin
        v_i := 0;
        for v_ticket in select * from jsonb_array_elements(v_row.content::jsonb -> 'data') loop
          v_i := v_i + 1;
          if v_ticket -> 'details' ->> 'error' = 'DeviceNotRegistered' then
            delete from public.push_tokens where token = v_row.tokens[v_i];
          end if;
        end loop;
      exception when others then
        null; -- an answer we can't read is not worth failing the job over
      end;
    end if;
    delete from public.push_deliveries where id = v_row.id;
  end loop;
end;
$$;

select cron.schedule('flow-push', '* * * * *', 'select private.process_push()');
