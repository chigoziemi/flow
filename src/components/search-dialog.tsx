"use client";

import { FileText, Gauge, LayoutGrid, MessageCircle, Rows3, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { SharedBoard, WorkspaceWithBoards } from "@/lib/data";
import { plain } from "@/lib/mentions";
import { createClient } from "@/lib/supabase/client";

type Result = {
  key: string;
  kind: "board" | "dashboard" | "doc" | "item" | "update";
  title: string;
  detail: string;
  href: string;
};

const SECTIONS: { kind: Result["kind"]; label: string }[] = [
  { kind: "board", label: "Boards" },
  { kind: "dashboard", label: "Dashboards" },
  { kind: "doc", label: "Docs" },
  { kind: "item", label: "Items" },
  { kind: "update", label: "Updates" },
];

const ICONS = { board: LayoutGrid, dashboard: Gauge, doc: FileText, item: Rows3, update: MessageCircle };

/** The words around the first match, for a doc found by its text. */
function snippet(text: string, q: string) {
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return "";
  const start = Math.max(0, at - 30);
  return (start > 0 ? "…" : "") + text.slice(start, at + q.length + 40).replace(/\s+/g, " ").trim() + "…";
}

/** Escapes LIKE wildcards so a search for "50%" means the text "50%". */
function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Search everything you can see: boards, dashboards, docs, items and updates. */
export function SearchDialog({
  workspaces,
  shared = [],
  onClose,
}: {
  workspaces: WorkspaceWithBoards[];
  shared?: SharedBoard[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<{ q: string; results: Result[] }>({ q: "", results: [] });
  const [active, setActive] = useState(0);
  const listId = useId();
  const latest = useRef("");
  const q = query.trim();

  // Boards and dashboards are already loaded; docs, items and updates come from the database.
  const local = useMemo(() => {
    if (!q) return [];
    const needle = q.toLowerCase();
    return workspaces.flatMap((ws) => [
      ...ws.boards
        .filter((b) => b.name.toLowerCase().includes(needle))
        .map((b): Result => ({ key: `b${b.id}`, kind: "board", title: b.name, detail: ws.name, href: `/boards/${b.id}` })),
      ...ws.dashboards
        .filter((d) => d.name.toLowerCase().includes(needle))
        .map((d): Result => ({ key: `d${d.id}`, kind: "dashboard", title: d.name, detail: ws.name, href: `/dashboards/${d.id}` })),
    ]).concat(
      shared
        .filter((b) => b.name.toLowerCase().includes(needle))
        .map((b): Result => ({ key: `b${b.id}`, kind: "board", title: b.name, detail: "Shared with me", href: `/boards/${b.id}` })),
    );
  }, [q, workspaces, shared]);

  useEffect(() => {
    latest.current = q;
    if (q.length < 2) return;
    const timer = setTimeout(async () => {
      const supabase = createClient();
      const pattern = likePattern(q);
      const wsName = new Map(workspaces.map((w) => [w.id, w.name]));
      const [docsByTitle, docsByText, items, updates] = await Promise.all([
        supabase.from("docs").select("id, title, workspace_id").ilike("title", pattern).limit(6),
        supabase.from("docs").select("id, title, workspace_id, content_text").ilike("content_text", pattern).limit(6),
        supabase.from("items").select("id, name, board_id, boards(name)").ilike("name", pattern).limit(12),
        supabase
          .from("item_updates")
          .select("id, body, item_id, board_id, items(name)")
          .ilike("body", pattern)
          .order("created_at", { ascending: false })
          .limit(6),
      ]);
      if (latest.current !== q) return;
      const docs = new Map<string, Result>();
      for (const d of [...(docsByTitle.data ?? []), ...(docsByText.data ?? [])]) {
        if (docs.has(d.id)) continue;
        const text = "content_text" in d && typeof d.content_text === "string" ? snippet(d.content_text, q) : "";
        docs.set(d.id, {
          key: `doc${d.id}`,
          kind: "doc",
          title: d.title || "Untitled doc",
          detail: text || wsName.get(d.workspace_id) || "",
          href: `/docs/${d.id}`,
        });
      }
      setRemote({
        q,
        results: [
          ...docs.values(),
          ...(items.data ?? []).map(
            (i): Result => ({
              key: `i${i.id}`,
              kind: "item",
              title: i.name,
              detail: i.boards?.name ?? "",
              href: `/boards/${i.board_id}?item=${i.id}`,
            }),
          ),
          ...(updates.data ?? []).map(
            (u): Result => ({
              key: `u${u.id}`,
              kind: "update",
              title: plain(u.body).replace(/\s+/g, " ").slice(0, 140),
              detail: u.items?.name ?? "",
              href: `/boards/${u.board_id}?item=${u.item_id}`,
            }),
          ),
        ],
      });
    }, 200);
    return () => clearTimeout(timer);
  }, [q, workspaces]);

  const fromServer = remote.q === q ? remote.results : [];
  const results = [...local, ...fromServer];
  const searching = q.length >= 2 && remote.q !== q;
  const current = Math.min(active, Math.max(results.length - 1, 0));

  function go(r: Result | undefined) {
    if (!r) return;
    onClose();
    router.push(r.href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((current + 1) % Math.max(results.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((current - 1 + results.length) % Math.max(results.length, 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[current]);
    } else if (e.key === "Escape") {
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/30 px-4 pt-3 sm:pt-[12vh] overflow-y-auto" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-xl border border-line bg-paper text-ink shadow-[0_24px_60px_rgba(0,0,0,0.3)]"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={18} className="shrink-0 text-grey" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search boards, docs, items and updates"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls={listId}
            aria-activedescendant={results[current] ? `${listId}-${results[current].key}` : undefined}
            aria-label="Search"
            className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-soft"
          />
          <kbd className="hidden rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-grey sm:block">Esc</kbd>
        </div>

        <div id={listId} role="listbox" aria-label="Results" className="scroll-quiet max-h-[60dvh] overflow-y-auto p-2">
          {!q && <p className="px-3 py-6 text-center text-sm text-grey">Type to search across every board you can see.</p>}
          {q && results.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-grey">
              {searching ? "Searching…" : q.length < 2 ? "Keep typing…" : `Nothing matches “${q}”.`}
            </p>
          )}
          {SECTIONS.map(({ kind, label }) => {
            const list = results.filter((r) => r.kind === kind);
            if (list.length === 0) return null;
            return (
              <div key={kind} role="group" aria-label={label} className="pb-1">
                <p className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wider text-grey">{label}</p>
                {list.map((r) => {
                  const index = results.indexOf(r);
                  const Icon = ICONS[r.kind];
                  return (
                    <div
                      key={r.key}
                      id={`${listId}-${r.key}`}
                      role="option"
                      aria-selected={index === current}
                      onMouseMove={() => setActive(index)}
                      onClick={() => go(r)}
                      className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 ${index === current ? "bg-wash" : ""}`}
                    >
                      <Icon size={16} className="shrink-0 text-grey" />
                      <span className="min-w-0 flex-1 truncate text-sm">{r.title}</span>
                      <span className="max-w-[40%] shrink-0 truncate text-xs text-grey">{r.detail}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {q && results.length > 0 && searching && <p className="px-3 py-2 text-xs text-grey">Searching items…</p>}
        </div>
      </div>
    </div>
  );
}
