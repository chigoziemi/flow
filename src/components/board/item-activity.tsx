"use client";

import { asIds, asTime, formatDuration } from "@/lib/computed";
import { FileInput, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDate, formatRange, isIsoDate } from "@/lib/dates";
import { createClient } from "@/lib/supabase/client";
import { timeAgo } from "@/lib/time";
import type { Column, Item, Member } from "@/lib/types";
import { asFiles, asPeople, displayLink } from "@/lib/values";
import { Avatar } from "../ui/avatar";
import { asTimeline, formatNumber } from "./cells";
import type { BoardApi } from "./use-board";

type Entry = {
  id: string;
  actor_id: string | null;
  automated: boolean;
  kind: string;
  column_id: string | null;
  old_value: unknown;
  new_value: unknown;
  created_at: string;
};

/** A readable version of one cell value, for "from … to …". */
export function describeValue(column: Column | undefined, value: unknown, members: Member[]): string | null {
  if (value === null || value === undefined || value === "") return null;
  switch (column?.type) {
    case "status":
      return column.settings.labels?.find((l) => l.id === value)?.text ?? "a removed label";
    case "person": {
      const names = asPeople(value).map((id) => {
        const m = members.find((x) => x.id === id);
        return m?.full_name || m?.email || "a former member";
      });
      return names.length ? names.join(", ") : null;
    }
    case "date":
      return isIsoDate(value) ? formatDate(value) : null;
    case "timeline": {
      const r = asTimeline(value);
      return r ? formatRange(r.from, r.to) : null;
    }
    case "checkbox":
      return value === true ? "checked" : "unchecked";
    case "number":
      return typeof value === "number" ? formatNumber(value, column.settings.unit) : String(value);
    case "file": {
      const files = asFiles(value);
      if (files.length === 0) return null;
      return files.length === 1 ? files[0].name : `${files.length} files`;
    }
    case "link":
      return displayLink(String(value));
    case "time": {
      const t = asTime(value);
      if (!t) return null;
      return t.since ? `timer running (${formatDuration(t.total)} before)` : formatDuration(t.total);
    }
    case "connect": {
      const n = asIds(value).length;
      return n ? `${n} linked ${n === 1 ? "item" : "items"}` : null;
    }
    default: {
      const text = String(value).replace(/\s+/g, " ");
      return text.length > 60 ? `${text.slice(0, 60)}…` : text;
    }
  }
}

/** Who changed what, newest first. */
export function ItemActivity({ api, item, members }: { api: BoardApi; item: Item; members: Member[] }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);

  // Reload whenever the item changes (its updated_at moves on every edit, local or live).
  useEffect(() => {
    let cancelled = false;
    void createClient()
      .from("item_activity")
      .select("id, actor_id, automated, kind, column_id, old_value, new_value, created_at")
      .eq("item_id", item.id)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(({ data, error }) => {
        if (cancelled) return;
        setFailed(Boolean(error));
        if (data) setEntries(data as Entry[]);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id, item.updated_at, item.data, item.name, item.group_id]);

  if (failed && !entries) return <p className="text-sm text-grey">Couldn&apos;t load the activity.</p>;
  if (!entries) return <p className="text-sm text-grey">Loading activity…</p>;
  if (entries.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
        <p className="font-serif text-lg">No activity yet</p>
        <p className="mt-1 text-sm text-grey">Changes to this {api.board.item_label.toLowerCase()} will be listed here.</p>
      </div>
    );
  }

  const groupName = (id: unknown) => api.groups.find((g) => g.id === id)?.title ?? "a deleted group";

  return (
    <ol className="space-y-4">
      {entries.map((e) => {
        const actor = e.actor_id ? members.find((m) => m.id === e.actor_id) : undefined;
        const formEntry = !e.actor_id && e.kind === "created";
        const who = e.automated || (!e.actor_id && !formEntry)
          ? "An automation"
          : formEntry
            ? "A form response"
            : actor?.full_name || actor?.email || "A former member";
        const column = e.column_id ? api.columns.find((c) => c.id === e.column_id) : undefined;
        const before = describeValue(column, e.old_value, members);
        const after = describeValue(column, e.new_value, members);

        let what: React.ReactNode;
        if (e.kind === "created") what = formEntry ? "added this" : "created this";
        else if (e.kind === "renamed") what = <>renamed this from <Q>{String(e.old_value ?? "")}</Q></>;
        else if (e.kind === "moved") what = <>moved this from <Q>{groupName(e.old_value)}</Q> to <Q>{groupName(e.new_value)}</Q></>;
        else if (!column) what = "changed a column that has since been deleted";
        else if (after === null) what = <>cleared <b className="font-medium">{column.title}</b>{before && <> (was <Q>{before}</Q>)</>}</>;
        else if (before === null) what = <>set <b className="font-medium">{column.title}</b> to <Q>{after}</Q></>;
        else what = <>changed <b className="font-medium">{column.title}</b> from <Q muted>{before}</Q> to <Q>{after}</Q></>;

        return (
          <li key={e.id} className="flex gap-3">
            <span className="mt-0.5 shrink-0">
              {actor && !e.automated ? (
                <Avatar member={actor} size={26} />
              ) : (
                <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-wash text-grey">
                  {formEntry ? <FileInput size={14} /> : <Zap size={14} />}
                </span>
              )}
            </span>
            <div className="min-w-0 text-sm leading-relaxed">
              <p>
                <span className="font-medium">{who}</span> {what}
                {e.automated && actor && <span className="text-grey"> (after {actor.full_name || actor.email}&apos;s change)</span>}
              </p>
              <p className="text-xs text-grey" title={new Date(e.created_at).toLocaleString("en-GB")}>
                {timeAgo(e.created_at)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Q({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return <span className={`rounded bg-wash px-1 py-px ${muted ? "text-grey line-through decoration-soft" : ""}`}>{children}</span>;
}
