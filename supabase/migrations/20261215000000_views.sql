-- ============ Phase 3: board views ============

-- Timeline columns hold a date range: {"from": "YYYY-MM-DD", "to": "YYYY-MM-DD"}.
alter table public.board_columns drop constraint board_columns_type_check;
alter table public.board_columns add constraint board_columns_type_check
  check (type in ('status', 'person', 'date', 'text', 'number', 'checkbox', 'timeline'));

-- Shared per-board view settings, e.g. {"kanban": {"column": "<status column id>"}}.
alter table public.boards add column view_settings jsonb not null default '{}'::jsonb;
