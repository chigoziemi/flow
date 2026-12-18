-- Appearance: light, dark or follow the device, plus an accent colour. Saved per person so
-- it follows them to other devices; the browser keeps a copy so pages load in it.
alter table public.profiles
  add column theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  add column accent text not null default 'ochre'
    check (accent in ('ochre', 'forest', 'slate', 'plum', 'teal', 'terracotta'));
grant update (theme, accent) on public.profiles to authenticated;
