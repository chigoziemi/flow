# Regwell Flow

Flow is a work-management app in the Regwell family: boards of items grouped into sections, with
typed columns (status, people, date, text, number, checkbox), inline editing, drag-and-drop and
bulk actions.

Stack: Next.js 16 (App Router, Cache Components), TypeScript, Tailwind CSS 4, Supabase (Postgres,
Auth, RLS), deployed on Vercel.

## Getting started

```bash
cp .env.example .env.local   # fill in the Supabase URL and publishable key
npm install
npm run dev
```

## How it fits together

- **Auth**: Supabase email + password. `src/proxy.ts` refreshes the session cookie and sends
  signed-out visitors to `/login`. Confirmation emails land on `/auth/callback`.
- **Data model** (`supabase/migrations`): `workspaces` → `boards` → `groups` + `board_columns`;
  `items` belong to a group and keep their cell values in `items.data` (JSON keyed by column id),
  so adding a column never needs a schema change. Rows are ordered by fractional `position`.
- **Security**: every table has row-level security. Access is "member of the board's workspace",
  checked by helper functions in the `private` schema (not exposed through the API).
- **Board UI** (`src/components/board`): `use-board.ts` holds board state and applies every
  change optimistically, rolling back with a toast if Supabase rejects it. Single cells are saved
  with the `set_item_value` RPC so concurrent edits to different cells never clobber each other.
- **Styling**: Regwell palette and fonts in `src/app/globals.css`; label colours are stored as keys
  (`sage`, `ochre`, …) and resolved to CSS variables, so dark mode can adjust them.

## Roadmap

1. **Core** (done): auth, workspaces, boards, groups, items, six column types, drag and drop,
   bulk actions, search and person filter.
2. **Collaboration**: item updates/comments, realtime, @mentions, notifications, invites.
3. **Views**: Kanban, Calendar, Timeline; sort and advanced filters.
4. **Power**: automations, dashboards, forms, files, templates.

## Supabase settings to check before going live

- Authentication → URL Configuration: set the Site URL to the Vercel domain and add
  `https://<domain>/auth/callback` to Redirect URLs.
- Regenerate types after schema changes:
  `npx supabase gen types typescript --project-id bpkiuyetzzabrylqoxel > src/lib/supabase/database.types.ts`
