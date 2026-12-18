"use client";

import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatFormula, makeComputed, NO_LINKED } from "@/lib/computed";
import { formulaForPeople, formulaForStorage, FormulaError } from "@/lib/formula";
import { createClient } from "@/lib/supabase/client";
import type { Column } from "@/lib/types";
import { useComputed } from "./computed-context";
import type { BoardApi } from "./use-board";
import { HelpLink } from "@/components/help/help-link";

/** Column types that need setting up before they show anything. */
export const CONFIGURABLE = ["formula", "connect", "mirror"] as const;

/** Set up a formula, connect or mirror column. */
export function ColumnSettingsDialog({
  api,
  column,
  onClose,
  onCancel = onClose,
}: {
  api: BoardApi;
  column: Column;
  /** After saving. */
  onClose: () => void;
  /** Closed without saving; defaults to onClose. */
  onCancel?: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const title =
    column.type === "formula" ? "Formula" : column.type === "connect" ? "Connect boards" : "Mirror";

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-3 sm:pt-[10vh] overflow-y-auto" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="col-settings-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-line bg-paper shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 id="col-settings-title" className="font-serif text-2xl">
              {title}: {column.title}
            </h2>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close" className="rounded-md p-1.5 text-grey hover:bg-wash">
            <X size={20} />
          </button>
        </header>
        <div className="px-6 py-5">
          {column.type === "formula" && <FormulaSettings api={api} column={column} onClose={onClose} onCancel={onCancel} />}
          {column.type === "connect" && <ConnectSettings api={api} column={column} onClose={onClose} onCancel={onCancel} />}
          {column.type === "mirror" && <MirrorSettings api={api} column={column} onClose={onClose} onCancel={onCancel} />}
        </div>
      </div>
    </div>
  );
}

const fieldClass =
  "w-full rounded-md border border-line bg-paper px-3 py-2 text-sm outline-none placeholder:text-soft focus:border-ink";

type SettingsProps = { api: BoardApi; column: Column; onClose: () => void; onCancel: () => void };

function Actions({ onCancel, disabled }: { onCancel: () => void; disabled?: boolean }) {
  return (
    <div className="mt-6 flex justify-end gap-2">
      <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm hover:bg-wash">
        Cancel
      </button>
      <button
        type="submit"
        disabled={disabled}
        className="rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50"
      >
        Save
      </button>
    </div>
  );
}

// ---------------- Formula ----------------

function FormulaSettings({ api, column, onClose, onCancel }: SettingsProps) {
  const linked = useComputed()?.linked;
  const others = api.columns.filter((c) => c.id !== column.id && c.type !== "file");
  const [text, setText] = useState(() => formulaForPeople(column.settings.formula ?? "", api.columns));
  const [unit, setUnit] = useState(column.settings.unit ?? "");
  const box = useRef<HTMLTextAreaElement>(null);

  // Check as you type, and preview the result on the first item.
  const check = useMemo(() => {
    if (!text.trim()) return { stored: "", error: null as string | null, preview: null as string | null };
    try {
      const stored = formulaForStorage(text, api.columns);
      const first = api.items.find((i) => !i.parent_id);
      let preview: string | null = null;
      if (first) {
        const draft = { ...column, settings: { ...column.settings, formula: stored, unit } };
        const computed = makeComputed(
          api.columns.map((c) => (c.id === column.id ? draft : c)),
          api.items,
          linked ?? NO_LINKED,
          [],
        );
        const r = computed.formula(first, draft);
        preview = r.error ? `Error: ${r.error}` : `${first.name}: ${formatFormula(r.value, unit) || "(empty)"}`;
      }
      return { stored, error: null, preview };
    } catch (e) {
      return { stored: "", error: e instanceof FormulaError ? e.message : "This formula can't be read.", preview: null };
    }
  }, [text, unit, api.columns, api.items, column, linked]);

  function insert(snippet: string) {
    const el = box.current;
    const at = el?.selectionStart ?? text.length;
    const next = text.slice(0, at) + snippet + text.slice(el?.selectionEnd ?? at);
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + snippet.length, at + snippet.length);
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (check.error) return;
        void api.updateColumn(column.id, { settings: { ...column.settings, formula: check.stored, unit: unit.trim() || undefined } });
        onClose();
      }}
    >
      <label htmlFor="formula-text" className="block text-sm font-medium">
        Formula
      </label>
      <textarea
        id="formula-text"
        ref={box}
        autoFocus
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="{Budget} - {Spent}"
        spellCheck={false}
        className={`${fieldClass} mt-1.5 font-mono`}
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {others.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => insert(`{${c.title}}`)}
            className="rounded-md border border-line px-2 py-0.5 text-xs hover:bg-wash"
          >
            {c.title}
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-grey">
        Use <code>{"{Column name}"}</code> for a column, numbers, <code>&quot;text&quot;</code>, and{" "}
        <code>+ - * / ( )</code>. Compare with <code>= &lt;&gt; &lt; &gt;</code>. Functions: IF, SUM, AVG, MIN, MAX,
        ROUND, ROUNDUP, ROUNDDOWN, ABS, AND, OR, NOT, CONCAT, TODAY(), DAYS(a, b). Dates count in days, so{" "}
        <code>{"{Due date} - TODAY()"}</code> is the days left.{" "}
        <HelpLink article="formulas" className="text-xs">Formula guide and examples</HelpLink>
      </p>
      {check.error && (
        <p role="alert" className="mt-3 rounded-md bg-oxblood-tint px-3 py-2 text-sm text-oxblood">
          {check.error}
        </p>
      )}
      {check.preview && <p className="mt-3 rounded-md bg-wash px-3 py-2 text-sm">{check.preview}</p>}

      <label htmlFor="formula-unit" className="mt-5 block text-sm font-medium">
        Unit <span className="font-normal text-grey">(optional, shown before the number)</span>
      </label>
      <input
        id="formula-unit"
        value={unit}
        maxLength={6}
        onChange={(e) => setUnit(e.target.value)}
        placeholder="£"
        className={`${fieldClass} mt-1.5 w-28`}
      />
      <Actions onCancel={onCancel} disabled={Boolean(check.error) || !text.trim()} />
    </form>
  );
}

// ---------------- Connect ----------------

type BoardOption = { id: string; name: string; workspace: string };

function useBoardOptions() {
  const [boards, setBoards] = useState<BoardOption[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void createClient()
      .from("boards")
      .select("id, name, workspaces(name)")
      .order("name")
      .then(({ data }) => {
        if (!cancelled)
          setBoards((data ?? []).map((b) => ({ id: b.id, name: b.name, workspace: b.workspaces?.name ?? "Shared with you" })));
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return boards;
}

function ConnectSettings({ api, column, onClose, onCancel }: SettingsProps) {
  const boards = useBoardOptions();
  const [boardId, setBoardId] = useState(column.settings.board_id ?? "");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!boardId) return;
        void api.updateColumn(column.id, { settings: { ...column.settings, board_id: boardId } });
        onClose();
      }}
    >
      <label htmlFor="connect-board" className="block text-sm font-medium">
        Link items from
      </label>
      <select
        id="connect-board"
        value={boardId}
        onChange={(e) => setBoardId(e.target.value)}
        className={`${fieldClass} mt-1.5`}
      >
        <option value="">{boards ? "Choose a board…" : "Loading boards…"}</option>
        {boards?.map((b) => (
          <option key={b.id} value={b.id}>
            {b.id === api.board.id ? `${b.name} (this board)` : `${b.name} · ${b.workspace}`}
          </option>
        ))}
      </select>
      <p className="mt-2 text-xs text-grey">
        Each {api.board.item_label.toLowerCase()} can then link to items on that board. Add a Mirror column to show their
        details here.
      </p>
      {column.settings.board_id && boardId !== column.settings.board_id && (
        <p className="mt-2 text-xs text-oxblood">Links already made to the old board will stop showing.</p>
      )}
      <Actions onCancel={onCancel} disabled={!boardId} />
    </form>
  );
}

// ---------------- Mirror ----------------

function MirrorSettings({ api, column, onClose, onCancel }: SettingsProps) {
  const connects = api.columns.filter((c) => c.type === "connect" && c.settings.board_id);
  const [connectId, setConnectId] = useState(column.settings.connect ?? connects[0]?.id ?? "");
  const [targetId, setTargetId] = useState(column.settings.column ?? "");
  const [targets, setTargets] = useState<{ board: string; columns: Column[] } | null>(null);
  const boardId = connects.find((c) => c.id === connectId)?.settings.board_id;

  useEffect(() => {
    if (!boardId) return;
    let cancelled = false;
    void createClient()
      .from("board_columns")
      .select("*")
      .eq("board_id", boardId)
      .order("position")
      .then(({ data }) => {
        if (!cancelled) setTargets({ board: boardId, columns: ((data ?? []) as Column[]).filter((c) => c.type !== "file") });
      });
    return () => {
      cancelled = true;
    };
  }, [boardId]);
  const options = targets && targets.board === boardId ? targets.columns : null;

  if (connects.length === 0) {
    return (
      <div>
        <p className="text-sm">
          A mirror shows a column from linked items, so this board needs a <strong>Connect boards</strong> column first.
        </p>
        <div className="mt-6 flex justify-end">
          <button type="button" onClick={onCancel} className="rounded-md bg-black px-4 py-2 text-sm font-medium text-cream">
            OK
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!connectId || !targetId) return;
        void api.updateColumn(column.id, { settings: { ...column.settings, connect: connectId, column: targetId } });
        onClose();
      }}
    >
      <label htmlFor="mirror-connect" className="block text-sm font-medium">
        Through
      </label>
      <select
        id="mirror-connect"
        value={connectId}
        onChange={(e) => {
          setConnectId(e.target.value);
          setTargetId("");
        }}
        className={`${fieldClass} mt-1.5`}
      >
        {connects.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </select>
      <label htmlFor="mirror-column" className="mt-4 block text-sm font-medium">
        Show
      </label>
      <select
        id="mirror-column"
        value={targetId}
        onChange={(e) => setTargetId(e.target.value)}
        className={`${fieldClass} mt-1.5`}
      >
        <option value="">{options ? "Choose a column…" : "Loading columns…"}</option>
        {options?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </select>
      <p className="mt-2 text-xs text-grey">Numbers are added up; statuses, dates and people are listed.</p>
      <Actions onCancel={onCancel} disabled={!connectId || !targetId} />
    </form>
  );
}
