-- ============ Docs: version history ============
-- Every merge (compact_doc) keeps a snapshot of the doc. One editing session is one version:
-- the newest version keeps being updated while people write, and a new one starts after
-- 10 quiet minutes, after an hour, when someone else picks the doc up after 2 quiet minutes,
-- or after someone names or restores a version.
-- Named versions are kept for good; unnamed ones, the newest 200 per doc.

create table public.doc_versions (
  id bigint generated always as identity primary key,
  doc_id uuid not null references public.docs(id) on delete cascade,
  -- Y.encodeStateAsUpdate of the whole doc at that point.
  state bytea not null,
  name text check (name is null or char_length(name) between 1 and 100),
  -- Everyone who edited during the version.
  editors uuid[] not null default '{}',
  restored_from bigint references public.doc_versions(id) on delete set null,
  -- Closed versions are never updated again; the next merge starts a new one.
  closed boolean not null default false,
  started_at timestamptz not null default now(),
  saved_at timestamptz not null default now()
);
create index doc_versions_doc_idx on public.doc_versions(doc_id, id desc);
create index doc_versions_restored_from_idx on public.doc_versions(restored_from);

alter table public.doc_versions enable row level security;
-- No direct access: the functions below check access themselves.
revoke all on public.doc_versions from anon, authenticated;

create or replace function private.doc_version_json(v public.doc_versions)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', v.id::text,
    'name', v.name,
    'editors', to_jsonb(v.editors),
    'startedAt', v.started_at,
    'savedAt', v.saved_at,
    'restoredFrom', case when v.restored_from is null then null else (
      select jsonb_build_object('id', r.id::text, 'savedAt', r.saved_at)
      from public.doc_versions r where r.id = v.restored_from) end
  );
$$;

/** compact_doc, now also keeping the version history. */
create or replace function public.compact_doc(p_doc uuid, p_state text, p_ids bigint[], p_text text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_state bytea := decode(p_state, 'base64');
  v_editors uuid[];
  v_last public.doc_versions;
begin
  if not private.can_edit_doc(p_doc) then raise exception 'not_allowed'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 5000 then raise exception 'too_many'; end if;
  select coalesce(array_agg(distinct created_by) filter (where created_by is not null), '{}')
    into v_editors from public.doc_updates where doc_id = p_doc and id = any(p_ids);
  update public.docs
  set state = v_state, content_text = left(coalesce(p_text, ''), 200000)
  where id = p_doc;
  delete from public.doc_updates where doc_id = p_doc and id = any(p_ids);

  -- Nothing new was written: no version to keep.
  if coalesce(array_length(p_ids, 1), 0) = 0 then return; end if;
  select * into v_last from public.doc_versions where doc_id = p_doc order by id desc limit 1;
  -- Keep adding to the newest version while people are still at it; someone new picking
  -- the doc up after a 2-minute pause starts a version of their own.
  if found and not v_last.closed and v_last.name is null
     and v_last.saved_at > now() - interval '10 minutes'
     and v_last.started_at > now() - interval '1 hour'
     and (v_editors <@ v_last.editors or v_last.saved_at > now() - interval '2 minutes') then
    update public.doc_versions
    set state = v_state,
        editors = array(select distinct e from unnest(v_last.editors || v_editors) e),
        saved_at = now()
    where id = v_last.id;
  else
    insert into public.doc_versions (doc_id, state, editors) values (p_doc, v_state, v_editors);
    delete from public.doc_versions
    where doc_id = p_doc and name is null and id not in (
      select id from public.doc_versions where doc_id = p_doc and name is null order by id desc limit 200);
  end if;
end;
$$;

/** Versions of a doc, newest first, 30 at a time (p_before: the last id already shown). */
create or replace function public.list_doc_versions(p_doc uuid, p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.user_doc_access((select auth.uid()), p_doc) is null then raise exception 'not_found'; end if;
  return coalesce((
    select jsonb_agg(private.doc_version_json(v) order by v.id desc)
    from (select * from public.doc_versions
          where doc_id = p_doc and (p_before is null or id < p_before)
          order by id desc limit 30) v), '[]'::jsonb);
end;
$$;

/** One version's Yjs state, base64. */
create or replace function public.get_doc_version(p_version bigint)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  v public.doc_versions;
begin
  select * into v from public.doc_versions where id = p_version;
  if not found or private.user_doc_access((select auth.uid()), v.doc_id) is null then raise exception 'not_found'; end if;
  return encode(v.state, 'base64');
end;
$$;

/**
 * Keeps the doc as it is now as its own version: a named one (p_name), or, with
 * p_restored_from, the result of restoring that version.
 */
create or replace function public.save_doc_version(p_doc uuid, p_state text, p_name text default null, p_restored_from bigint default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v public.doc_versions;
begin
  if not private.can_edit_doc(p_doc) then raise exception 'not_allowed'; end if;
  if p_restored_from is not null
     and not exists (select 1 from public.doc_versions where id = p_restored_from and doc_id = p_doc) then
    raise exception 'not_found';
  end if;
  update public.doc_versions set closed = true where doc_id = p_doc and not closed;
  insert into public.doc_versions (doc_id, state, name, editors, restored_from, closed)
  values (p_doc, decode(p_state, 'base64'), nullif(left(btrim(coalesce(p_name, '')), 100), ''),
          array[(select auth.uid())], p_restored_from, true)
  returning * into v;
  return private.doc_version_json(v);
end;
$$;

/** Names a version (or clears its name). Named versions are kept for good. */
create or replace function public.rename_doc_version(p_version bigint, p_name text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_doc uuid;
begin
  select doc_id into v_doc from public.doc_versions where id = p_version;
  if v_doc is null or not private.can_edit_doc(v_doc) then raise exception 'not_found'; end if;
  update public.doc_versions
  set name = nullif(left(btrim(coalesce(p_name, '')), 100), ''), closed = true
  where id = p_version;
end;
$$;

revoke execute on function private.doc_version_json(public.doc_versions) from public, anon, authenticated;
revoke execute on function public.list_doc_versions(uuid, bigint), public.get_doc_version(bigint),
  public.save_doc_version(uuid, text, text, bigint), public.rename_doc_version(bigint, text) from public, anon;
grant execute on function public.list_doc_versions(uuid, bigint), public.get_doc_version(bigint),
  public.save_doc_version(uuid, text, text, bigint), public.rename_doc_version(bigint, text) to authenticated;
