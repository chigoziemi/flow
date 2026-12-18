-- ============ Phase 13: Docs (step 4a: comments) ============
-- Comment threads live inside the doc's own Yjs data (they sync and save with the doc). This
-- migration only adds the notifications for them.

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('mention', 'assigned', 'invited', 'automation', 'reminder', 'doc_mention', 'doc_comment'));

/**
 * Tells people about a comment in a doc: the others in the thread for a reply, or the doc's
 * creator for a new thread (the editor passes the ids). Skips the commenter, anyone who
 * can't open the doc, and repeats from the same person within 2 minutes. Returns how many
 * people were told.
 */
create or replace function public.comment_in_doc(p_doc uuid, p_users uuid[], p_excerpt text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_doc public.docs;
  v_me uuid := (select auth.uid());
  v_user uuid;
  v_count integer := 0;
begin
  if not private.can_edit_doc(p_doc) then raise exception 'not_allowed'; end if;
  select * into v_doc from public.docs where id = p_doc;
  foreach v_user in array coalesce(p_users, '{}'::uuid[]) loop
    continue when v_user is null or v_user = v_me;
    continue when private.user_doc_access(v_user, p_doc) is null;
    continue when exists (
      select 1 from public.notifications
      where user_id = v_user and actor_id = v_me and doc_id = p_doc and kind = 'doc_comment'
        and created_at > now() - interval '2 minutes'
    );
    insert into public.notifications (user_id, actor_id, kind, workspace_id, doc_id, message)
    values (v_user, v_me, 'doc_comment', v_doc.workspace_id, p_doc,
            left(coalesce(nullif(trim(p_excerpt), ''), 'a comment'), 140));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.comment_in_doc(uuid, uuid[], text) from public, anon;
grant execute on function public.comment_in_doc(uuid, uuid[], text) to authenticated;

-- Push text for doc comments.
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
        when 'doc_comment' then coalesce(private.person_label(n.actor_id), 'Someone') || ' commented in “'
          || coalesce(nullif(d.title, ''), 'a doc') || '”: ' || coalesce(n.message, '')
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
