"use client";

import { AlertCircle, Pause, Play, RotateCcw, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { colorVar, onColor } from "@/lib/colors";
import { asIds, asTime, formatDuration, formatFormula, timeSeconds } from "@/lib/computed";
import type { Column, ItemData } from "@/lib/types";
import { Popover } from "../ui/popover";
import { useConfirm } from "../ui/confirm";
import { useComputed } from "./computed-context";

type Props = {
  column: Column;
  value: ItemData[string] | undefined;
  onChange: (value: ItemData[string]) => void;
  itemId?: string;
};

function NotSetUp({ text }: { text: string }) {
  return <span className="flex h-full items-center justify-center px-2 text-xs text-soft">{text}</span>;
}

// ---------------- Formula ----------------

export function FormulaCell({ column, itemId }: Props) {
  const ctx = useComputed();
  const item = itemId ? ctx?.items.get(itemId) : undefined;
  if (!column.settings.formula) return <NotSetUp text="Set up formula" />;
  if (!ctx || !item) return null;
  const { value, error } = ctx.computed.formula(item, column);
  if (error) {
    return (
      <span className="flex h-full items-center justify-center text-oxblood" title={error} aria-label={`Formula error: ${error}`}>
        <AlertCircle size={15} />
      </span>
    );
  }
  return (
    <span className="flex h-full items-center justify-center truncate px-2 font-mono text-[13px]">
      {formatFormula(value, column.settings.unit)}
    </span>
  );
}

// ---------------- Mirror ----------------

export function MirrorCell({ column, itemId }: Props) {
  const ctx = useComputed();
  const item = itemId ? ctx?.items.get(itemId) : undefined;
  if (!column.settings.connect || !column.settings.column) return <NotSetUp text="Set up mirror" />;
  if (!ctx || !item) return null;
  const { target, items } = ctx.computed.mirror(item, column);
  if (!target || items.length === 0) return null;

  if (target.type === "status") {
    const labels = items.flatMap((i) => target.settings.labels?.find((l) => l.id === i.data[target.id]) ?? []);
    const unique = [...new Map(labels.map((l) => [l.id, l])).values()];
    return (
      <span className="flex h-full items-center gap-1 overflow-hidden px-1.5" title={labels.map((l) => l.text).join(", ")}>
        {unique.map((l) => (
          <span
            key={l.id}
            className="truncate rounded px-1.5 py-0.5 text-[11px] font-medium"
            style={{ background: colorVar(l.color), color: onColor(l.color) }}
          >
            {l.text}
          </span>
        ))}
      </span>
    );
  }
  const text = ctx.computed.mirrorText(item, column);
  return (
    <span className="flex h-full items-center justify-center truncate px-2 text-[13px]" title={text}>
      {text}
    </span>
  );
}

// ---------------- Connect ----------------

export function ConnectCell({ column, value, onChange }: Props) {
  const ctx = useComputed();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const anchor = useRef<HTMLButtonElement>(null);
  const boardId = column.settings.board_id;
  if (!boardId) return <NotSetUp text="Choose a board" />;

  const ids = asIds(value);
  const chosen = ids.flatMap((id) => ctx?.items.get(id) ?? []);
  const options = (ctx?.linked.items ?? []).filter((i) => i.board_id === boardId);
  const q = query.trim().toLowerCase();
  const shown = q ? options.filter((i) => i.name.toLowerCase().includes(q)) : options;
  const boardName = ctx?.computed.boardName(boardId) ?? "the connected board";

  function toggle(id: string) {
    onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  }

  return (
    <>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={chosen.length ? `Linked: ${chosen.map((i) => i.name).join(", ")}` : `Link items from ${boardName}`}
        className="flex h-full w-full items-center gap-1 overflow-hidden px-1.5 hover:bg-wash"
      >
        {chosen.map((i) => (
          <span key={i.id} className="max-w-[140px] shrink-0 truncate rounded border border-line bg-wash px-1.5 py-0.5 text-xs">
            {i.name}
          </span>
        ))}
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} className="w-72 p-2">
        <p className="px-1.5 pb-1.5 text-xs text-grey">Items on {boardName}</p>
        <label className="mb-1.5 flex items-center gap-2 rounded-md border border-line px-2 py-1 text-sm focus-within:border-ink">
          <Search size={14} className="text-grey" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            aria-label={`Search ${boardName}`}
            className="w-full bg-transparent outline-none placeholder:text-soft"
          />
        </label>
        <div className="scroll-quiet max-h-64 overflow-y-auto">
          {shown.length === 0 && <p className="px-2 py-3 text-sm text-grey">{options.length ? "No matches." : "Nothing to link yet."}</p>}
          {shown.map((i) => (
            <label key={i.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-wash">
              <input
                type="checkbox"
                checked={ids.includes(i.id)}
                onChange={() => toggle(i.id)}
                className="h-4 w-4 accent-[var(--ink)]"
              />
              <span className="truncate">{i.name}</span>
            </label>
          ))}
        </div>
      </Popover>
    </>
  );
}

// ---------------- Time tracking ----------------

export function TimeCell({ value, onChange }: Props) {
  const ask = useConfirm();
  const t = asTime(value);
  const running = Boolean(t?.since);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);

  // A stopped timer has no start time, so `now` only matters while it runs.
  const seconds = timeSeconds(t, now);

  function toggle(at: number) {
    if (running) onChange({ total: timeSeconds(t, at) });
    else onChange({ total: t?.total ?? 0, since: new Date(at).toISOString() });
  }

  return (
    <div className="group/time flex h-full items-center gap-1.5 px-2">
      <button
        type="button"
        onClick={(e) => toggle(e.timeStamp + performance.timeOrigin)}
        aria-label={running ? "Stop timer" : "Start timer"}
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
          running ? "bg-oxblood text-paper" : "border border-line text-grey hover:border-ink hover:text-ink"
        }`}
      >
        {running ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" className="ml-0.5" />}
      </button>
      <span className={`flex-1 font-mono text-[13px] ${t ? "" : "text-soft"}`}>
        {t ? formatDuration(seconds, running) : "0h 00m"}
      </span>
      {t && !running && (
        <button
          type="button"
          aria-label="Reset timer"
          onClick={async () => {
            if (await ask({ title: "Reset this timer?", message: `${formatDuration(seconds)} logged will be cleared.`, confirmLabel: "Reset" }))
              onChange(null);
          }}
          className="rounded p-0.5 text-soft opacity-0 hover:text-ink group-hover/time:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <RotateCcw size={13} />
        </button>
      )}
    </div>
  );
}
