"use client";

import { ArrowUpRight, X } from "lucide-react";
import { useState } from "react";
import { colorVar, onColor } from "@/lib/colors";
import type { Item } from "@/lib/types";
import { DONE_RE } from "@/lib/values";
import type { BoardApi } from "./use-board";

/** An item's place on the board: its parent or subitems, and what it waits on or holds up. */
export function ItemRelated({ api, item, onOpenItem }: { api: BoardApi; item: Item; onOpenItem: (id: string) => void }) {
  const byId = new Map(api.items.map((i) => [i.id, i]));
  const parent = item.parent_id ? byId.get(item.parent_id) : undefined;
  const subitems = api.subitemsByParent.get(item.id) ?? [];
  const waitingOn = api.dependencies.filter((d) => d.item_id === item.id).flatMap((d) => byId.get(d.depends_on) ?? []);
  const blocking = api.dependencies.filter((d) => d.depends_on === item.id).flatMap((d) => byId.get(d.item_id) ?? []);
  const label = api.board.item_label.toLowerCase();

  // Anything else on the board can be waited on; the database refuses loops.
  const taken = new Set([item.id, ...waitingOn.map((i) => i.id)]);
  const choices = api.groups
    .map((g) => ({
      group: g,
      items: api.items
        .filter((i) => i.group_id === g.id && !taken.has(i.id))
        .sort((a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0) || a.position - b.position),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-7">
      {parent && (
        <Section title="Subitem of">
          <ItemLine api={api} item={parent} onOpen={onOpenItem} />
        </Section>
      )}

      {!item.parent_id && (
        <Section title="Subitems" count={subitems.length}>
          {subitems.map((s) => (
            <ItemLine key={s.id} api={api} item={s} onOpen={onOpenItem} />
          ))}
          {!api.readOnly && <AddSubitem onAdd={(name) => api.addSubitem(item.id, name)} itemName={item.name} />}
        </Section>
      )}

      <Section
        title="Waiting on"
        count={waitingOn.length}
        hint={`${capitalise(label)}s that need to finish before this one can.`}
      >
        {waitingOn.map((w) => (
          <ItemLine
            key={w.id}
            api={api}
            item={w}
            onOpen={onOpenItem}
            onRemove={api.readOnly ? undefined : () => void api.removeDependency(item.id, w.id)}
            removeLabel={`Stop waiting on ${w.name}`}
          />
        ))}
        {choices.length > 0 && !api.readOnly && (
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) void api.addDependency(item.id, e.target.value);
            }}
            aria-label="Add what this waits on"
            className="mt-1 w-full rounded-md border border-line bg-paper px-2.5 py-2 text-sm outline-none focus:border-ink"
          >
            <option value="">+ Add what this waits on…</option>
            {choices.map(({ group, items }) => (
              <optgroup key={group.id} label={group.title}>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.parent_id ? `↳ ${i.name}` : i.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
      </Section>

      {blocking.length > 0 && (
        <Section title="Holding up" count={blocking.length} hint={`${capitalise(label)}s waiting on this one.`}>
          {blocking.map((b) => (
            <ItemLine key={b.id} api={api} item={b} onOpen={onOpenItem} />
          ))}
        </Section>
      )}
    </div>
  );
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function Section({
  title,
  count,
  hint,
  children,
}: {
  title: string;
  count?: number;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="text-xs font-medium uppercase tracking-wide text-grey">
        {title}
        {count ? ` · ${count}` : ""}
      </h3>
      {hint && <p className="mt-0.5 text-xs text-soft">{hint}</p>}
      <div className="mt-2 space-y-1.5">{children}</div>
    </section>
  );
}

/** The item's first status, for a glance at whether it's finished. */
function statusOf(api: BoardApi, item: Item) {
  for (const c of api.columns) {
    if (c.type !== "status") continue;
    const label = c.settings.labels?.find((l) => l.id === item.data[c.id]);
    if (label) return label;
  }
  return null;
}

function ItemLine({
  api,
  item,
  onOpen,
  onRemove,
  removeLabel,
}: {
  api: BoardApi;
  item: Item;
  onOpen: (id: string) => void;
  onRemove?: () => void;
  removeLabel?: string;
}) {
  const status = statusOf(api, item);
  const done = status ? DONE_RE.test(status.text) : false;
  const group = api.groups.find((g) => g.id === item.group_id);
  return (
    <div className="group/line flex items-center gap-2 rounded-md border border-line bg-paper px-3 py-2">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorVar(group?.color) }} aria-hidden />
      <button
        type="button"
        onClick={() => onOpen(item.id)}
        className={`min-w-0 flex-1 truncate text-left text-sm hover:underline hover:underline-offset-2 ${done ? "text-grey line-through" : ""}`}
      >
        {item.name}
      </button>
      {status && (
        <span
          className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium"
          style={{ background: colorVar(status.color), color: onColor(status.color) }}
        >
          {status.text}
        </span>
      )}
      <button
        type="button"
        onClick={() => onOpen(item.id)}
        aria-label={`Open ${item.name}`}
        className="shrink-0 rounded p-0.5 text-grey hover:bg-wash"
      >
        <ArrowUpRight size={15} />
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={removeLabel} className="shrink-0 rounded p-0.5 text-grey hover:bg-wash">
          <X size={15} />
        </button>
      )}
    </div>
  );
}

function AddSubitem({ onAdd, itemName }: { onAdd: (name: string) => void; itemName: string }) {
  const [value, setValue] = useState("");
  function submit() {
    const name = value.trim();
    if (!name) return;
    onAdd(name.slice(0, 255));
    setValue("");
  }
  return (
    <input
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") submit();
        if (e.key === "Escape") setValue("");
      }}
      placeholder="+ Add subitem"
      aria-label={`Add a subitem to ${itemName}`}
      className="w-full rounded-md border border-dashed border-line bg-transparent px-3 py-2 text-sm outline-none placeholder:text-soft focus:border-ink"
    />
  );
}
