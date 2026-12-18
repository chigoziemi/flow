"use client";

import { FileSpreadsheet, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  cellText,
  convertCell,
  guessType,
  IMPORT_TYPES,
  labelsFor,
  MAX_IMPORT_ROWS,
  parseCsv,
  type RawCell,
} from "@/lib/import";
import { COLUMN_TYPES, type ColumnType, type ItemData, type Member } from "@/lib/types";
import { useToast } from "../ui/toast";
import type { BoardApi } from "./use-board";
import { HelpLink } from "@/components/help/help-link";

type Mapping = { kind: "name" } | { kind: "skip" } | { kind: "existing"; columnId: string } | { kind: "new"; type: ColumnType };
type Sheet = { file: string; headers: string[]; rows: RawCell[][]; truncated: boolean };

const typeLabel = (t: ColumnType) => COLUMN_TYPES.find((c) => c.type === t)?.label ?? t;

async function readFile(file: File): Promise<Sheet> {
  let table: RawCell[][];
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    table = (await readSheet(file)) as RawCell[][];
  } else {
    table = parseCsv(await file.text());
  }
  const [head = [], ...body] = table.filter((r) => r.some((c) => cellText(c) !== ""));
  const width = Math.max(head.length, ...body.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => cellText(head[i] ?? null) || `Column ${i + 1}`);
  return {
    file: file.name.replace(/\.[^.]+$/, ""),
    headers,
    rows: body.slice(0, MAX_IMPORT_ROWS).map((r) => headers.map((_, i) => r[i] ?? null)),
    truncated: body.length > MAX_IMPORT_ROWS,
  };
}

/** Bring rows from a CSV or Excel file onto the board, matching or creating columns. */
export function ImportDialog({ api, members, onClose }: { api: BoardApi; members: Member[]; onClose: () => void }) {
  const toast = useToast();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Mapping[]>([]);
  const [groupId, setGroupId] = useState<string>("new");
  const [busy, setBusy] = useState(false);
  const label = api.board.item_label.toLowerCase();
  const targets = api.columns.filter((c) => IMPORT_TYPES.includes(c.type));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const s = await readFile(file);
      if (s.rows.length === 0) {
        setError("That file has no rows under its header row.");
        return;
      }
      const nameAt = Math.max(0, s.headers.findIndex((h) => /^(name|item|title|task|subject)s?$/i.test(h.trim())));
      setMapping(
        s.headers.map((h, i): Mapping => {
          if (i === nameAt) return { kind: "name" };
          const same = targets.find((c) => c.title.trim().toLowerCase() === h.trim().toLowerCase());
          if (same) return { kind: "existing", columnId: same.id };
          return { kind: "new", type: guessType(h, s.rows.map((r) => r[i])) };
        }),
      );
      setSheet(s);
    } catch {
      setError("That file couldn't be read. Save it as .csv or .xlsx and try again.");
    }
  }

  const nameIndex = mapping.findIndex((m) => m.kind === "name");
  const preview = useMemo(() => sheet?.rows.slice(0, 3) ?? [], [sheet]);

  async function run() {
    if (!sheet || nameIndex < 0) return;
    setBusy(true);
    const values = (i: number) => sheet.rows.map((r) => r[i]);

    // New columns, with status labels made from the values in the file.
    const created = new Map<number, { id: string; type: ColumnType; title: string; settings: { labels?: ReturnType<typeof labelsFor> } }>();
    mapping.forEach((m, i) => {
      if (m.kind !== "new") return;
      const taken = new Set([...api.columns.map((c) => c.title), ...[...created.values()].map((c) => c.title)]);
      let title = sheet.headers[i].slice(0, 80);
      for (let n = 2; taken.has(title); n++) title = `${sheet.headers[i].slice(0, 76)} ${n}`;
      created.set(i, {
        id: crypto.randomUUID(),
        type: m.type,
        title,
        settings: m.type === "status" ? { labels: labelsFor(values(i)) } : {},
      });
    });

    // Existing status columns get any labels they're missing.
    const labelsByColumn = new Map<string, ReturnType<typeof labelsFor>>();
    for (const [i, m] of mapping.entries()) {
      if (m.kind !== "existing") continue;
      const col = api.columns.find((c) => c.id === m.columnId);
      if (col?.type !== "status") continue;
      const before = col.settings.labels ?? [];
      const after = labelsFor(values(i), labelsByColumn.get(col.id) ?? before);
      labelsByColumn.set(col.id, after);
    }
    for (const [id, labels] of labelsByColumn) {
      const col = api.columns.find((c) => c.id === id)!;
      if (labels.length !== (col.settings.labels ?? []).length) await api.updateColumn(id, { settings: { ...col.settings, labels } });
    }

    // Where each file column's values go: its column id and type, and status labels to match.
    const targetOf = (m: Mapping, i: number) => {
      if (m.kind === "new") {
        const c = created.get(i)!;
        return { id: c.id, type: c.type, labels: c.settings.labels };
      }
      if (m.kind === "existing") {
        const col = api.columns.find((c) => c.id === m.columnId);
        if (!col) return null;
        return { id: col.id, type: col.type, labels: labelsByColumn.get(col.id) ?? col.settings.labels };
      }
      return null;
    };

    const rows = sheet.rows.flatMap((r) => {
      const name = cellText(r[nameIndex]).slice(0, 255);
      if (!name) return [];
      const data: ItemData = {};
      mapping.forEach((m, i) => {
        const target = targetOf(m, i);
        if (!target) return;
        const v = convertCell(r[i], target.type, { labels: target.labels, members });
        if (v !== null && !(Array.isArray(v) && v.length === 0)) data[target.id] = v;
      });
      return [{ name, data }];
    });

    const res = await api.importData({
      group: groupId === "new" ? { title: sheet.file } : { id: groupId },
      columns: [...created.values()],
      rows,
    });
    setBusy(false);
    if (res.error) {
      setError(`Stopped after ${res.added} of ${rows.length}: ${res.error}`);
      return;
    }
    const skipped = sheet.rows.length - rows.length;
    toast(`Imported ${res.added} ${res.added === 1 ? label : `${label}s`}${skipped ? ` (${skipped} without a name skipped)` : ""}`);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 px-4 pt-3 sm:pt-[6vh] overflow-y-auto" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86dvh] w-full max-w-2xl flex-col rounded-xl border border-line bg-paper shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 id="import-title" className="font-serif text-2xl">
              Import {label}s
            </h2>
            <p className="mt-0.5 text-sm text-grey">
              From a CSV or Excel (.xlsx) file. The first row should be the column names.{" "}
              <HelpLink article="import-and-export" />
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="rounded-md p-1.5 text-grey hover:bg-wash">
            <X size={20} />
          </button>
        </header>

        <div className="scroll-quiet flex-1 overflow-y-auto px-6 py-5">
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line px-4 py-4 hover:bg-wash">
            <FileSpreadsheet size={22} className="text-grey" />
            <span className="text-sm">
              {sheet ? (
                <>
                  <span className="font-medium">{sheet.file}</span> · {sheet.rows.length} rows
                  {sheet.truncated && ` (only the first ${MAX_IMPORT_ROWS} will be imported)`} · choose another file
                </>
              ) : (
                "Choose a file"
              )}
            </span>
            <input
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,text/csv"
              aria-label="File to import"
              className="sr-only"
              onChange={(e) => void choose(e.target.files?.[0])}
            />
          </label>

          {error && (
            <p role="alert" className="mt-3 rounded-md bg-oxblood-tint px-3 py-2 text-sm text-oxblood">
              {error}
            </p>
          )}

          {sheet && (
            <>
              <h3 className="mt-6 text-xs font-medium uppercase tracking-wide text-grey">Columns</h3>
              <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
                {sheet.headers.map((h, i) => {
                  const m = mapping[i];
                  const value =
                    m.kind === "name" ? "name" : m.kind === "skip" ? "skip" : m.kind === "existing" ? `col:${m.columnId}` : "new";
                  return (
                    <li key={i} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{h}</p>
                        <p className="truncate text-xs text-grey">
                          {preview.map((r) => cellText(r[i])).filter(Boolean).join(" · ") || "empty"}
                        </p>
                      </div>
                      <select
                        aria-label={`Import "${h}" as`}
                        value={value}
                        onChange={(e) => {
                          const v = e.target.value;
                          setMapping((ms) =>
                            ms.map((x, j) => {
                              if (j === i) {
                                if (v === "name") return { kind: "name" };
                                if (v === "skip") return { kind: "skip" };
                                if (v === "new") return { kind: "new", type: guessType(h, sheet.rows.map((r) => r[i])) };
                                return { kind: "existing", columnId: v.slice(4) };
                              }
                              // Only one column can be the name.
                              return v === "name" && x.kind === "name" ? { kind: "new", type: "text" } : x;
                            }),
                          );
                        }}
                        className="rounded-md border border-line bg-paper px-2 py-1.5 text-sm outline-none focus:border-ink"
                      >
                        <option value="name">{api.board.item_label} name</option>
                        <option value="new">New column</option>
                        {targets.map((c) => (
                          <option key={c.id} value={`col:${c.id}`}>
                            {c.title}
                          </option>
                        ))}
                        <option value="skip">Don&apos;t import</option>
                      </select>
                      {m.kind === "new" && (
                        <select
                          aria-label={`Type of new column "${h}"`}
                          value={m.type}
                          onChange={(e) =>
                            setMapping((ms) => ms.map((x, j) => (j === i ? { kind: "new", type: e.target.value as ColumnType } : x)))
                          }
                          className="rounded-md border border-line bg-paper px-2 py-1.5 text-sm outline-none focus:border-ink"
                        >
                          {IMPORT_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {typeLabel(t)}
                            </option>
                          ))}
                        </select>
                      )}
                    </li>
                  );
                })}
              </ul>
              {nameIndex < 0 && (
                <p className="mt-2 text-sm text-oxblood">Choose which column holds each {label}&apos;s name.</p>
              )}

              <label htmlFor="import-group" className="mt-6 block text-xs font-medium uppercase tracking-wide text-grey">
                Add to
              </label>
              <select
                id="import-group"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                className="mt-2 w-full rounded-md border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-ink"
              >
                <option value="new">A new group, “{sheet.file}”</option>
                {api.groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-line px-6 py-4">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-md px-4 py-2 text-sm hover:bg-wash">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void run()}
            disabled={!sheet || nameIndex < 0 || busy}
            className="rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Importing…" : sheet ? `Import ${sheet.rows.length} rows` : "Import"}
          </button>
        </footer>
      </div>
    </div>
  );
}
