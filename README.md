# Regwell Flow

Flow is a work-management app in the Regwell family: boards of items grouped into sections, with
typed columns, four views, automations, public forms, files, dashboards, templates and a
personal "My work" list.

Stack: Next.js 16 (App Router, Cache Components), TypeScript, Tailwind CSS 4, Supabase (Postgres,
Auth, RLS), deployed on Vercel.

## Getting started

```bash
cp .env.example .env.local   # Supabase URL + publishable key; SUPABASE_SECRET_KEY only for invites
npm install
npm run dev
```

## How it fits together

- **Auth**: Supabase email + password. `src/proxy.ts` refreshes the session cookie and sends
  signed-out visitors to `/login`; `/` is the public landing page (signed-in people go to `/home`),
  and `/f/<id>` public forms need no session. Confirmation emails land on `/auth/callback`.
  People change their name, avatar colour and password at `/settings`; profiles only allow
  `full_name` and `avatar_color` to be updated.
- **Data model** (`supabase/migrations`): `workspaces` → `boards` → `groups` + `board_columns`;
  `items` belong to a group and keep their cell values in `items.data` (JSON keyed by column id),
  so adding a column never needs a schema change. Rows are ordered by fractional `position`.
- **Security**: every table has row-level security. Access is "member of the board's workspace",
  checked by helper functions in the `private` schema (not exposed through the API).
- **Board UI** (`src/components/board`): `use-board.ts` holds board state and applies every
  change optimistically, rolling back with a toast if Supabase rejects it. Single cells are saved
  with the `set_item_value` RPC so concurrent edits to different cells never clobber each other.
- **Collaboration**: item updates live in `item_updates` (side panel, `?item=<id>` in the URL).
  Mentions are stored inline as `@[Name](user-id)`; database triggers turn mentions and new
  People-column assignments into `notifications`. Boards, updates and notifications stay live
  through Supabase Realtime (same RLS as reads); open channels with `openChannel()` in
  `src/lib/supabase/live.ts`, not `supabase.channel()` directly. The board channel also carries
  presence ("viewing now").
- **Invites**: owners and admins invite from the members dialog. The server action checks the
  caller's role with their own session, then uses the secret key (`src/lib/supabase/admin.ts`) to
  send Supabase's invite email to new people or add existing accounts directly.
- **Views**: Table, Kanban, Calendar and Timeline (`?view=` in the URL) all render the same
  filtered and sorted item list from `board-view.tsx`; filter and sort rules live in
  `board/filters.ts`. Each view remembers which column it uses in `boards.view_settings`.
  Timeline bars read a Timeline column (`{from, to}`) or fall back to a Date column.
- **Files**: Files columns store `{path, name, size, type}` lists; the objects live in the private
  `board-files` bucket under `<board>/<item>/`, readable only by board members (10 MB each).
  Deleting items, groups, columns or boards removes their objects through the Storage API.
- **Forms**: one `board_forms` row per board. Anyone with the link can read it and submit through
  the `get_public_form` / `submit_form` functions (validated and rate-limited in SQL).
- **Automations**: `automations` rows (`trigger` + `action` JSON) run in a database trigger on item
  changes, plus a daily pg_cron job for "when a date arrives".
- **Activity**: a trigger on `items` records every create, rename, move and cell change in
  `item_activity` (who, from, to), shown in the item panel's Activity tab.
- **Dashboards, My work, search**: dashboards keep their widgets as JSON on `dashboards`; `my_work()`
  returns items you're in a People column of; Ctrl/⌘ K searches boards, items and updates.
  `duplicate_board()` copies a board's structure (and optionally items) with new ids.
- **Returning to a page**: Next keeps visited pages alive in the background, so the board reloads
  its data whenever its Realtime channel (re)connects, and server-loaded pages call
  `useRefreshOnReturn()`.
- **Dialogs**: never `window.confirm`/`alert`; use `useConfirm()` from `src/components/ui/confirm.tsx`.
- **Styling**: Regwell palette and fonts in `src/app/globals.css`; label colours are stored as keys
  (`sage`, `ochre`, …) and resolved to CSS variables, so dark mode can adjust them.

## Roadmap

1. **Core** (done): auth, workspaces, boards, groups, items, six column types, drag and drop,
   bulk actions, search and person filter.
2. **Collaboration** (done): item updates, realtime sync and presence, @mentions, notifications,
   workspace invites and members.
3. **Views** (done): Kanban, Calendar, Timeline; sort and advanced filters.
4. **Power** (done): automations, dashboards, forms, files, templates.
5. **Everyday** (done): landing page, account settings, My work, global search, item activity,
   duplicate board, CSV export, mobile navigation.

## Supabase settings to check before going live

- Authentication → URL Configuration: set the Site URL to the Vercel domain and add
  `https://<domain>/auth/callback` to Redirect URLs.
- Regenerate types after schema changes:
  `npx supabase gen types typescript --project-id bpkiuyetzzabrylqoxel > src/lib/supabase/database.types.ts`
