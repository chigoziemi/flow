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
- **Security**: every table has row-level security. `private.user_board_access(user, board)` answers
  `edit`, `view` or nothing, and every policy goes through it (`can_access_board` to read,
  `can_edit_board` to write). Viewers (a workspace role), guests set to "Can view" and everyone on
  an archived board get `view`. A private board is seen only by owners, admins, its creator and the
  people added to it (rows in `board_guests`, which holds both guests and members added to a
  private board). The helpers live in the `private` schema (not exposed through the API). The
  boards read policy checks the row's own columns, because `insert … returning` can't look the new
  board up by id. Updates to boards, items, groups, columns and forms are granted column by column, so
  nobody (guests included) can move a board or item to another workspace or board.
- **Guests** (`board_guests`): owners and admins invite someone to one board from the board's
  Invite dialog. Guests see and edit that board only, never the workspace, its other boards or
  dashboards. `board_people()` lists a board's members and guests; boards shared with you appear
  under "Shared with me".
- **Trash and archive**: deleting an item, group or board sets `deleted_at` (through
  `trash_items` / `trash_group` / `trash_board`) and adds a `trash` row. Row-level security hides
  anything with `deleted_at`, so ordinary queries never see it. Open boards drop trashed rows
  when the `trash` insert arrives over realtime. `restore_trash` puts things back;
  `purge_trash` and the daily `/api/cron/trash` job (03:30 UTC, entries older than 30 days) delete
  for good and remove the files. Archived boards (`archived_at`) leave the sidebar and turn
  read-only; `/trash` and `/archive` list both.
- **API** (`/api/v1`, guide at `/developers`): personal tokens from Account settings
  (`api_tokens` stores a SHA-256 hash and the last four characters; 120 requests a minute each).
  Each route passes the token to a `public.api_*` function, which checks it, sets `auth.uid()` to
  its owner for the transaction and applies their own board access, so no session or service key
  is involved and the activity log, mentions and triggers see the right person.
- **Webhooks and Slack** (`webhooks`, `webhook_deliveries`): board managers add them from the
  board menu → Integrations. Triggers on `items` and `item_updates` queue a delivery per change and
  send it with pg_net, so changes made anywhere (app, API, forms, automations) are covered.
  Webhooks are signed (`X-Flow-Signature`: HMAC-SHA256 of `<timestamp>.<body>`); Slack gets a
  readable message. `private.process_webhooks()` runs every minute (pg_cron): it records
  responses, retries failures after 1, 5, 30, 120 and 360 minutes, switches a webhook off after 15
  failed deliveries in a row, and keeps 14 days of history. URLs must be public HTTPS host names.
- **Subitems and dependencies**: a subitem is an item with `parent_id` (one level, same group as
  its parent, enforced by triggers). Kanban, Calendar, Timeline and dashboards show top-level
  items only. `item_dependencies` records "item waits on item" (same board, loops refused); the
  item panel's Related tab edits both, and Timeline draws arrows (red when dates clash).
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
- **Daily digest**: `/api/cron/digest` (Vercel Cron, 07:00 UTC, `vercel.json`) emails each person
  their unread, not-yet-emailed notifications through Resend, from `no-reply@regwell.co.uk`.
  It does nothing until `RESEND_API_KEY` and `CRON_SECRET` are set in Vercel. People opt out in
  Account settings (`profiles.email_digest`).
- **Computed columns**: Formula, Mirror and Time tracking values are worked out in the browser
  (`src/lib/computed.ts`, `src/lib/formula.ts`), never stored. Formulas are kept with column ids
  (`{3f2a…}`) and shown with titles, so renaming a column doesn't break them; the parser is a
  small hand-written one (no `eval`). Connect boards cells store item ids; `use-linked.ts`
  loads the linked boards so Mirror columns can read them. Time tracking stores
  `{total, since}` and ticks locally. `ComputedContext` hands the results to cells, filters,
  sort and CSV export.
- **Import**: `src/lib/import.ts` parses CSV/TSV (delimiter detected, UK day-first dates) and
  `.xlsx` (via `read-excel-file`, loaded only when needed), guesses a type for each column and
  saves group, columns, then items in batches of 500. Up to 5,000 rows.
- **Plans and billing**: plans are per workspace (`workspace_billing`, `src/lib/plans.ts`). Free
  allows 3 members and 5 boards, enforced by triggers that raise `plan_limit_members` /
  `plan_limit_boards`; Business unlocks the API, webhooks, Slack and the audit log
  (`private.workspace_plan()`). Payments go through Stripe Checkout and the customer portal
  (`src/lib/stripe.ts`); products and prices are created on first use (lookup keys
  `flow_{plan}_{interval}`). Seats follow the member count. Stripe calls
  `/api/stripe/webhook` and the billing page also re-syncs on return, so either path updates the
  plan. Nothing works until these are set in Vercel:
  - `STRIPE_SECRET_KEY` (test key first)
  - `STRIPE_WEBHOOK_SECRET`, from a webhook endpoint at
    `https://flow.regwell.co.uk/api/stripe/webhook` sending `checkout.session.completed` and
    `customer.subscription.created`, `.updated`, `.deleted`
  - `SUPABASE_SECRET_KEY` (already needed for invites)
- **Audit log**: triggers write member, guest, board, integration and billing changes to
  `workspace_audit`; owners and admins on Business read it at `/workspaces/{id}/audit`. Kept for a
  year (`flow-audit-retention`).
- **Dialogs**: never `window.confirm`/`alert`; use `useConfirm()` from `src/components/ui/confirm.tsx`.
- **Styling**: Regwell palette and fonts in `src/app/globals.css`; label colours are stored as keys
  (`sage`, `ochre`, …) and resolved to CSS variables, so dark mode can adjust them.
- **Help centre**: public pages at `/help` (guides), `/help/{slug}` and `/help/whats-new`. Guides
  are TS modules in `src/content/help/` (a small Markdown subset rendered by
  `src/components/help/markdown.tsx`), listed in reading order in `src/content/help/index.ts`.
  Announcements live in `src/content/whats-new.ts`, newest first; a dot shows on Help in the
  sidebar and account menu until the user opens What's new (kept in `localStorage`). Link to a
  guide from the app with `<HelpLink article="slug" />`.
  **When you ship a feature**: update or add its guide, and add a What's new entry.

## Roadmap

1. **Core** (done): auth, workspaces, boards, groups, items, six column types, drag and drop,
   bulk actions, search and person filter.
2. **Collaboration** (done): item updates, realtime sync and presence, @mentions, notifications,
   workspace invites and members.
3. **Views** (done): Kanban, Calendar, Timeline; sort and advanced filters.
4. **Power** (done): automations, dashboards, forms, files, templates.
5. **Everyday** (done): landing page, account settings, My work, global search, item activity,
   duplicate board, CSV export, mobile navigation.
6. **Teams** (done): subitems, board guests, item dependencies with Timeline arrows, daily email
   digest.
7. **Data** (done): CSV/Excel import, Formula, Connect boards, Mirror and Time tracking columns.
8. **Safety and control** (done): trash with 30-day restore, archived boards, view-only members and
   guests, private boards.
9. **Integrations** (done): personal API tokens and a REST API, signed outgoing webhooks with
   retries and a delivery log, Slack channel posts.
10. **Polish** (done): installable app (manifest, icons, service worker with an offline page and
    banner), keyboard shortcuts (`?` for help, `G` then a letter to jump, `N` and `/` on boards),
    and a Getting started checklist on Home.
11. **Time and planning** (done): personal reminders on items (sent to the bell by the
    `flow-reminders` cron job every minute), repeating items (copied by `flow-recurrences` each
    hour), a Workload view of each person's load per week against a capacity, and Timeline
    baselines that show how far each item has slipped.
12. **Billing and plans** (done): Free, Pro and Business plans per workspace with Stripe Checkout,
    the customer portal and per-member seats; Free limits; Business-only API, webhooks and Slack;
    a workspace audit log; pricing on the landing page.

## Supabase settings to check before going live

- Authentication → URL Configuration: set the Site URL to the Vercel domain and add
  `https://<domain>/auth/callback` to Redirect URLs.
- Regenerate types after schema changes:
  `npx supabase gen types typescript --project-id bpkiuyetzzabrylqoxel > src/lib/supabase/database.types.ts`
