-- ============ Phase 13: Docs (step 2: mentions, docs on items) ============

-- ---------- @mentions in docs ----------
alter table public.notifications add column doc_id uuid references public.docs(id) on delete cascade;
create index notifications_doc_idx on public.notifications(doc_id);
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('mention', 'assigned', 'invited', 'automation', 'reminder', 'doc_mention'));

/**
 * Tells someone they were @mentioned in a doc. Called by the editor that inserted the
 * mention. Skips people who can't open the doc, and repeats within 10 minutes.
 * Returns whether they can see it (so the editor can say so if not).
 */
create or replace function public.mention_in_doc(p_doc uuid, p_user uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_doc public.docs;
  v_me uuid := (select auth.uid());
begin
  if not private.can_edit_doc(p_doc) then raise exception 'not_allowed'; end if;
  if p_user is null or p_user = v_me then return true; end if;
  if private.user_doc_access(p_user, p_doc) is null then return false; end if;
  select * into v_doc from public.docs where id = p_doc;
  if exists (
    select 1 from public.notifications
    where user_id = p_user and actor_id = v_me and doc_id = p_doc and kind = 'doc_mention'
      and created_at > now() - interval '10 minutes'
  ) then
    return true;
  end if;
  insert into public.notifications (user_id, actor_id, kind, workspace_id, doc_id, message)
  values (p_user, v_me, 'doc_mention', v_doc.workspace_id, p_doc, coalesce(nullif(v_doc.title, ''), 'Untitled doc'));
  return true;
end;
$$;
revoke execute on function public.mention_in_doc(uuid, uuid) from public, anon;
grant execute on function public.mention_in_doc(uuid, uuid) to authenticated;

-- Push text and data for doc mentions.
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
        when 'doc_mention' then coalesce(private.person_label(n.actor_id), 'Someone') || ' mentioned you in “'
          || coalesce(nullif(d.title, ''), n.message, 'a doc') || '”'
        when 'automation' then coalesce(n.message, 'An automation flagged ' || coalesce('“' || i.name || '”', 'an item'))
        else coalesce(n.message, 'Something changed on ' || coalesce('“' || i.name || '”', 'an item'))
      end, 178),
    'data', jsonb_strip_nulls(jsonb_build_object(
      'notificationId', n.id, 'boardId', n.board_id, 'itemId', n.item_id, 'docId', n.doc_id, 'kind', n.kind))
  )
  from public.notifications n
  left join public.boards b on b.id = n.board_id
  left join public.workspaces w on w.id = n.workspace_id
  left join public.items i on i.id = n.item_id
  left join public.docs d on d.id = n.doc_id
  where n.id = p_id;
$$;

-- Digest: doc title and link, and only docs the person can still open.
create or replace function public.digest_batch()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(u order by u ->> 'email'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'user_id', p.id,
      'email', p.email,
      'name', p.full_name,
      'total', count(*),
      'notifications', (jsonb_agg(jsonb_build_object(
        'id', n.id,
        'kind', n.kind,
        'message', n.message,
        'actor', coalesce(a.full_name, a.email),
        'board_id', n.board_id,
        'board', b.name,
        'item_id', n.item_id,
        'item', i.name,
        'doc_id', n.doc_id,
        'doc', coalesce(nullif(d.title, ''), 'Untitled doc'),
        'workspace', w.name,
        'created_at', n.created_at
      ) order by n.created_at desc))
    ) as u
    from public.notifications n
    join public.profiles p on p.id = n.user_id
    left join public.profiles a on a.id = n.actor_id
    left join public.boards b on b.id = n.board_id
    left join public.items i on i.id = n.item_id
    left join public.docs d on d.id = n.doc_id
    left join public.workspaces w on w.id = n.workspace_id
    where n.read_at is null and n.emailed_at is null
      and n.created_at > now() - interval '7 days'
      and p.email_digest and p.email is not null
      and (n.board_id is null or private.user_can_access_board(p.id, n.board_id))
      and (n.doc_id is null or private.user_doc_access(p.id, n.doc_id) is not null)
      and (i.id is null or i.deleted_at is null)
    group by p.id
  ) s;
$$;

-- ---------- Docs on items ----------
create table public.item_docs (
  item_id uuid not null references public.items(id) on delete cascade,
  doc_id uuid not null references public.docs(id) on delete cascade,
  -- The item's board, for policies and live updates.
  board_id uuid not null references public.boards(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (item_id, doc_id)
);
create index item_docs_doc_idx on public.item_docs(doc_id);
create index item_docs_board_idx on public.item_docs(board_id);
create index item_docs_created_by_idx on public.item_docs(created_by);

-- A doc can go on an item if you can edit the board and open the doc, and the doc is in
-- the board's workspace.
create or replace function private.can_link_doc(p_item uuid, p_board uuid, p_doc uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(
    private.can_edit_board(p_board)
    and private.can_access_doc(p_doc)
    and exists (
      select 1 from public.items i
      join public.boards b on b.id = i.board_id
      join public.docs d on d.workspace_id = b.workspace_id
      where i.id = p_item and i.board_id = p_board and d.id = p_doc
    ), false);
$$;
revoke execute on function private.can_link_doc(uuid, uuid, uuid) from public, anon;
grant execute on function private.can_link_doc(uuid, uuid, uuid) to authenticated, service_role;

alter table public.item_docs enable row level security;
create policy "item docs: read with board" on public.item_docs for select to authenticated
  using (private.can_access_board(board_id));
create policy "item docs: editors link" on public.item_docs for insert to authenticated
  with check (created_by = (select auth.uid()) and private.can_link_doc(item_id, board_id, doc_id));
create policy "item docs: editors unlink" on public.item_docs for delete to authenticated
  using (private.can_edit_board(board_id));
grant select, delete on public.item_docs to authenticated;
grant insert (item_id, doc_id, board_id) on public.item_docs to authenticated;
revoke all on public.item_docs from anon;
alter publication supabase_realtime add table public.item_docs;

/** Makes a doc named after an item, in its board's workspace, and puts it on the item. */
create or replace function public.create_item_doc(p_item uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_item public.items;
  v_ws uuid;
  v_doc uuid;
begin
  select * into v_item from public.items where id = p_item and deleted_at is null;
  if not found then raise exception 'not_found'; end if;
  select workspace_id into v_ws from public.boards where id = v_item.board_id;
  if not private.can_edit_board(v_item.board_id)
     or not private.has_workspace_role(v_ws, array['owner', 'admin', 'member']::public.workspace_role[]) then
    raise exception 'not_allowed';
  end if;
  insert into public.docs (workspace_id, title, position, created_by)
  values (v_ws, left(v_item.name, 200),
    coalesce((select max(position) from public.docs where workspace_id = v_ws), 0) + 1, (select auth.uid()))
  returning id into v_doc;
  insert into public.item_docs (item_id, doc_id, board_id, created_by)
  values (p_item, v_doc, v_item.board_id, (select auth.uid()));
  return v_doc;
end;
$$;
revoke execute on function public.create_item_doc(uuid) from public, anon;
grant execute on function public.create_item_doc(uuid) to authenticated;
