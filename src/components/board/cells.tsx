"use client";

import { Check, CircleUserRound, Download, FileText, Paperclip, Plus, Trash2, Upload, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { colorVar, LABEL_COLORS, onColor } from "@/lib/colors";
import { addDays, daysBetween, formatDate, formatRange, isIsoDate, todayIso } from "@/lib/dates";
import type { Column, ColumnSettings, FileValue, ItemData, Member, StatusLabel, TimelineValue } from "@/lib/types";
import { Avatar } from "../ui/avatar";
import { Popover } from "../ui/popover";
import { fileUrl, removeStoredFiles, uploadItemFile } from "@/lib/files";
import { asFiles, asPeople, displayLink, EMAIL_RE, formatBytes, normalizeLink } from "@/lib/values";
import { useToast } from "../ui/toast";
import { useConfirm } from "../ui/confirm";
import { ConnectCell, FormulaCell, MirrorCell, TimeCell } from "./computed-cells";
import { useReadOnly } from "../ui/read-only";

type Value = ItemData[string] | undefined;

type CellProps = {
  column: Column;
  value: Value;
  onChange: (value: ItemData[string]) => void;
  members: Member[];
  onUpdateSettings: (settings: ColumnSettings) => void;
  /** Needed by Files cells, which upload under <board>/<item>/. */
  boardId?: string;
  itemId?: string;
};

export function Cell(props: CellProps) {
  // On a board you can only view, cells show their value but can't be opened for editing.
  if (useReadOnly()) {
    return (
      <div inert className="h-full">
        <CellByType {...props} />
      </div>
    );
  }
  return <CellByType {...props} />;
}

function CellByType(props: CellProps) {
  switch (props.column.type) {
    case "status":
      return <StatusCell {...props} />;
    case "person":
      return <PersonCell {...props} />;
    case "date":
      return <DateCell {...props} />;
    case "number":
      return <NumberCell {...props} />;
    case "checkbox":
      return <CheckboxCell {...props} />;
    case "timeline":
      return <TimelineCell {...props} />;
    case "file":
      return <FileCell {...props} />;
    case "email":
      return <EmailCell {...props} />;
    case "link":
      return <LinkCell {...props} />;
    case "formula":
      return <FormulaCell {...props} />;
    case "mirror":
      return <MirrorCell {...props} />;
    case "connect":
      return <ConnectCell {...props} />;
    case "time":
      return <TimeCell {...props} />;
    default:
      return <TextCell {...props} />;
  }
}

// ---------------- Status ----------------

function StatusCell({ column, value, onChange, onUpdateSettings }: CellProps) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const labels = column.settings.labels ?? [];
  const current = labels.find((l) => l.id === value);

  return (
    <>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="group/status relative flex h-full w-full items-center justify-center px-2 text-[13px] font-medium transition-[filter] hover:brightness-95"
        style={{ background: colorVar(current?.color ?? "sand"), color: onColor(current?.color ?? "sand") }}
      >
        <span className="truncate">{current?.text ?? ""}</span>
        {/* Monday-style folded corner on hover hints that the cell opens */}
        <span
          className="absolute right-0 top-0 h-2.5 w-2.5 opacity-0 transition-opacity group-hover/status:opacity-100"
          style={{ background: "linear-gradient(225deg, var(--paper) 50%, rgba(0,0,0,0.15) 50%)" }}
        />
      </button>
      <Popover
        anchorRef={anchor}
        open={open}
        onClose={() => {
          setOpen(false);
          setEditing(false);
        }}
        align="center"
        className="w-60 p-3"
      >
        {editing ? (
          <LabelEditor labels={labels} onChange={(labels) => onUpdateSettings({ ...column.settings, labels })} onDone={() => setEditing(false)} />
        ) : (
          <div className="space-y-1.5">
            {labels.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => {
                  onChange(l.id);
                  setOpen(false);
                }}
                className="flex h-8 w-full items-center justify-center rounded-md text-[13px] font-medium transition-[filter] hover:brightness-95"
                style={{ background: colorVar(l.color), color: onColor(l.color) }}
              >
                {l.text || " "}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="flex h-8 w-full items-center justify-center rounded-md border border-dashed border-line text-[13px] text-grey hover:bg-wash"
            >
              Clear
            </button>
            <div className="border-t border-line pt-2">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="w-full rounded-md py-1 text-sm text-grey hover:bg-wash hover:text-ink"
              >
                Edit labels
              </button>
            </div>
          </div>
        )}
      </Popover>
    </>
  );
}

function LabelEditor({
  labels,
  onChange,
  onDone,
}: {
  labels: StatusLabel[];
  onChange: (labels: StatusLabel[]) => void;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(labels);
  const [pickerFor, setPickerFor] = useState<string | null>(null);

  function save(next: StatusLabel[]) {
    setDraft(next);
    onChange(next);
  }

  return (
    <div className="space-y-2">
      {draft.map((l) => (
        <div key={l.id}>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Change colour"
              onClick={() => setPickerFor(pickerFor === l.id ? null : l.id)}
              className="h-7 w-7 shrink-0 rounded-md"
              style={{ background: colorVar(l.color) }}
            />
            <input
              defaultValue={l.text}
              maxLength={40}
              onBlur={(e) => {
                const text = e.target.value.trim();
                if (text !== l.text) save(draft.map((x) => (x.id === l.id ? { ...x, text } : x)));
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              className="h-7 min-w-0 flex-1 rounded-md border border-line bg-paper px-2 text-sm outline-none focus:border-ink"
            />
            <button
              type="button"
              aria-label={`Remove ${l.text}`}
              onClick={() => save(draft.filter((x) => x.id !== l.id))}
              className="rounded p-1 text-grey hover:bg-wash hover:text-oxblood"
            >
              <X size={14} />
            </button>
          </div>
          {pickerFor === l.id && (
            <div className="mt-1.5 grid grid-cols-6 gap-1">
              {LABEL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  onClick={() => {
                    save(draft.map((x) => (x.id === l.id ? { ...x, color: c } : x)));
                    setPickerFor(null);
                  }}
                  className="flex h-6 items-center justify-center rounded"
                  style={{ background: colorVar(c) }}
                >
                  {l.color === c && <Check size={12} color={onColor(c)} />}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          save([
            ...draft,
            {
              id: crypto.randomUUID().slice(0, 8),
              text: "New label",
              color: LABEL_COLORS.find((c) => c !== "sand" && !draft.some((d) => d.color === c)) ?? "slate",
            },
          ])
        }
        className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-line py-1.5 text-sm text-grey hover:bg-wash hover:text-ink"
      >
        <Plus size={14} /> New label
      </button>
      <button
        type="button"
        onClick={onDone}
        className="w-full rounded-md bg-black py-1.5 text-sm font-medium text-cream hover:opacity-90"
      >
        Done
      </button>
    </div>
  );
}

// ---------------- Person ----------------

function PersonCell({ value, onChange, members }: CellProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const anchor = useRef<HTMLButtonElement>(null);
  const ids = asPeople(value);
  const assigned = ids.map((id) => members.find((m) => m.id === id)).filter(Boolean) as Member[];
  const q = query.trim().toLowerCase();
  const filtered = members.filter(
    (m) => !q || m.full_name?.toLowerCase().includes(q) || m.email?.toLowerCase().includes(q),
  );

  return (
    <>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="group/person flex h-full w-full items-center justify-center hover:bg-wash"
        aria-label="Assign people"
      >
        {assigned.length === 0 ? (
          <CircleUserRound size={22} strokeWidth={1.4} className="text-soft group-hover/person:text-grey" />
        ) : (
          <span className="flex -space-x-1.5">
            {assigned.slice(0, 2).map((m) => (
              <Avatar key={m.id} member={m} size={26} />
            ))}
            {assigned.length > 2 && (
              <span className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full bg-ink text-[11px] font-medium text-paper ring-2 ring-paper">
                +{assigned.length - 2}
              </span>
            )}
          </span>
        )}
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} align="center" className="w-64 p-2">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search names"
          className="mb-1.5 w-full rounded-md border border-line bg-paper px-2 py-1.5 text-sm outline-none focus:border-ink"
        />
        <div className="max-h-64 overflow-y-auto">
          {filtered.map((m) => {
            const on = ids.includes(m.id);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChange(on ? ids.filter((x) => x !== m.id) : [...ids, m.id])}
                className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-wash"
              >
                <Avatar member={m} size={24} />
                <span className="min-w-0 flex-1 truncate">{m.full_name || m.email}</span>
                {on && <Check size={15} className="text-link" />}
              </button>
            );
          })}
          {filtered.length === 0 && <p className="px-2 py-2 text-sm text-grey">No one matches.</p>}
        </div>
        <p className="mt-1.5 border-t border-line px-2 pt-2 text-xs text-grey">
          Missing someone? Use Invite at the top of the board.
        </p>
      </Popover>
    </>
  );
}

// ---------------- Date ----------------

export { formatDate };

function DateCell({ value, onChange }: CellProps) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const iso = typeof value === "string" ? value : null;
  const overdue = iso !== null && iso < todayIso();

  return (
    <>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="group/date flex h-full w-full items-center justify-center gap-1 px-2 text-[13px] hover:bg-wash"
      >
        {iso ? (
          <span className={overdue ? "text-oxblood" : ""}>{formatDate(iso)}</span>
        ) : (
          <span className="text-soft opacity-0 group-hover/date:opacity-100">+ Add date</span>
        )}
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} align="center" className="w-56 space-y-2 p-3">
        <input
          type="date"
          autoFocus
          defaultValue={iso ?? ""}
          onChange={(e) => {
            if (e.target.value) {
              onChange(e.target.value);
              setOpen(false);
            }
          }}
          className="w-full rounded-md border border-line bg-paper px-2 py-1.5 text-sm outline-none focus:border-ink"
        />
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              onChange(todayIso());
              setOpen(false);
            }}
            className="flex-1 rounded-md border border-line py-1 text-sm hover:bg-wash"
          >
            Today
          </button>
          {iso && (
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="flex-1 rounded-md border border-line py-1 text-sm text-oxblood hover:bg-wash"
            >
              Clear
            </button>
          )}
        </div>
      </Popover>
    </>
  );
}

// ---------------- Text ----------------

function TextCell({ value, onChange }: CellProps) {
  const [editing, setEditing] = useState(false);
  const text = typeof value === "string" ? value : "";

  if (editing) {
    return (
      <input
        autoFocus
        defaultValue={text}
        maxLength={2000}
        onBlur={(e) => {
          setEditing(false);
          if (e.target.value !== text) onChange(e.target.value.trim() || null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setEditing(false);
        }}
        className="h-full w-full border border-ink bg-paper px-2 text-[13px] outline-none"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      title={text || undefined}
      className="flex h-full w-full items-center px-2 text-left text-[13px] hover:bg-wash"
    >
      <span className="truncate">{text}</span>
    </button>
  );
}

// ---------------- Number ----------------

function NumberCell({ value, onChange, column }: CellProps) {
  const [editing, setEditing] = useState(false);
  const num = typeof value === "number" ? value : null;

  if (editing) {
    return (
      <input
        autoFocus
        type="number"
        step="any"
        defaultValue={num ?? ""}
        onBlur={(e) => {
          setEditing(false);
          const raw = e.target.value.trim();
          const next = raw === "" ? null : Number(raw);
          if (next !== num && (next === null || Number.isFinite(next))) onChange(next);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setEditing(false);
        }}
        className="h-full w-full border border-ink bg-paper px-2 text-center text-[13px] outline-none"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className="flex h-full w-full items-center justify-center px-2 font-mono text-[13px] hover:bg-wash"
    >
      {num !== null ? formatNumber(num, column.settings.unit) : ""}
    </button>
  );
}

export function formatNumber(n: number, unit?: string) {
  const s = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(n);
  return unit ? `${unit}${s}` : s;
}

// ---------------- Checkbox ----------------

function CheckboxCell({ value, onChange }: CellProps) {
  const on = value === true;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={() => onChange(on ? null : true)}
      className="flex h-full w-full items-center justify-center hover:bg-wash"
    >
      <span
        className={`flex h-[18px] w-[18px] items-center justify-center rounded border ${
          on ? "border-transparent bg-[var(--label-sage)] text-white" : "border-soft"
        }`}
      >
        {on && <Check size={13} strokeWidth={3} />}
      </span>
    </button>
  );
}

// ---------------- Timeline ----------------

export function asTimeline(value: unknown): TimelineValue | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Partial<TimelineValue>;
  return isIsoDate(v.from) && isIsoDate(v.to) ? { from: v.from, to: v.to } : null;
}

function TimelineCell({ value, onChange }: CellProps) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const range = asTimeline(value);
  const today = todayIso();

  // How far through the range today is, for the fill (Monday-style).
  let progress = 0;
  if (range) {
    const total = daysBetween(range.from, range.to) + 1;
    progress = Math.max(0, Math.min(1, (daysBetween(range.from, today) + 1) / total));
  }

  function save(from: string, to: string) {
    if (!from || !to) return;
    onChange(from <= to ? { from, to } : { from: to, to: from });
  }

  return (
    <>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="group/tl flex h-full w-full items-center justify-center px-2 hover:bg-wash"
      >
        {range ? (
          <span
            className="relative w-full overflow-hidden rounded-full py-0.5 text-center text-[12px] font-medium text-paper"
            style={{ background: "var(--soft)" }}
          >
            <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${progress * 100}%` }} />
            <span className="relative">{formatRange(range.from, range.to)}</span>
          </span>
        ) : (
          <span className="text-[13px] text-soft opacity-0 group-hover/tl:opacity-100">+ Set dates</span>
        )}
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} align="center" className="w-64 space-y-2.5 p-3">
        <TimelineEditor range={range} onSave={save} />
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              save(today, addDays(today, 6));
              setOpen(false);
            }}
            className="flex-1 rounded-md border border-line py-1 text-sm hover:bg-wash"
          >
            Next 7 days
          </button>
          {range && (
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="flex-1 rounded-md border border-line py-1 text-sm text-oxblood hover:bg-wash"
            >
              Clear
            </button>
          )}
        </div>
      </Popover>
    </>
  );
}

function TimelineEditor({ range, onSave }: { range: TimelineValue | null; onSave: (from: string, to: string) => void }) {
  const [from, setFrom] = useState(range?.from ?? "");
  const [to, setTo] = useState(range?.to ?? "");
  const input = "w-full rounded-md border border-line bg-paper px-2 py-1.5 text-sm outline-none focus:border-ink";
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="space-y-1 text-xs text-grey">
        Start
        <input
          type="date"
          autoFocus
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            const end = to && to >= e.target.value ? to : e.target.value;
            setTo(end);
            onSave(e.target.value, end);
          }}
          className={input}
        />
      </label>
      <label className="space-y-1 text-xs text-grey">
        End
        <input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) => {
            setTo(e.target.value);
            onSave(from || e.target.value, e.target.value);
          }}
          className={input}
        />
      </label>
    </div>
  );
}

// ---------------- Email and link ----------------

/** A text cell that validates on save and shows a clickable value. */
function ValidatedTextCell({
  value,
  onChange,
  parse,
  href,
  display,
  invalidMessage,
  inputType,
}: CellProps & {
  parse: (raw: string) => string | null;
  href: (v: string) => string;
  display: (v: string) => string;
  invalidMessage: string;
  inputType: "email" | "url";
}) {
  const [editing, setEditing] = useState(false);
  const toast = useToast();
  const text = typeof value === "string" ? value : "";

  if (editing) {
    return (
      <input
        autoFocus
        type={inputType}
        defaultValue={text}
        maxLength={2000}
        onBlur={(e) => {
          setEditing(false);
          const raw = e.target.value.trim();
          if (raw === text) return;
          if (!raw) return onChange(null);
          const next = parse(raw);
          if (next) onChange(next);
          else toast(invalidMessage);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") setEditing(false);
        }}
        className="h-full w-full border border-ink bg-paper px-2 text-[13px] outline-none"
      />
    );
  }
  return (
    <div className="group/vt flex h-full w-full items-center hover:bg-wash">
      {text ? (
        <a
          href={href(text)}
          target={inputType === "url" ? "_blank" : undefined}
          rel="noopener noreferrer"
          title={text}
          className="min-w-0 flex-1 truncate px-2 text-[13px] text-link underline-offset-2 hover:underline"
        >
          {display(text)}
        </a>
      ) : (
        <span className="flex-1" />
      )}
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={text ? "Edit" : "Add"}
        className={`h-full shrink-0 px-2 text-grey ${text ? "opacity-0 group-hover/vt:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100" : "flex-1 text-left"}`}
      >
        {text ? <span className="text-xs">Edit</span> : ""}
      </button>
    </div>
  );
}

function EmailCell(props: CellProps) {
  return (
    <ValidatedTextCell
      {...props}
      inputType="email"
      parse={(raw) => (EMAIL_RE.test(raw) && raw.length <= 254 ? raw : null)}
      href={(v) => `mailto:${v}`}
      display={(v) => v}
      invalidMessage="That doesn't look like an email address"
    />
  );
}

function LinkCell(props: CellProps) {
  return (
    <ValidatedTextCell
      {...props}
      inputType="url"
      parse={normalizeLink}
      href={(v) => v}
      display={displayLink}
      invalidMessage="That doesn't look like a web address"
    />
  );
}

// ---------------- Files ----------------

function FileCell({ value, onChange, boardId, itemId }: CellProps) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const files = asFiles(value);

  return (
    <>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={files.length === 0 ? "Add files" : files.length === 1 ? `File: ${files[0].name}` : `${files.length} files`}
        className="group/file flex h-full w-full items-center justify-center gap-1 px-2 text-[13px] hover:bg-wash"
      >
        {files.length === 0 ? (
          <Paperclip size={16} className="text-soft group-hover/file:text-grey" />
        ) : (
          <>
            <FileText size={15} className="shrink-0 text-grey" />
            <span className="truncate">{files.length === 1 ? files[0].name : `${files.length} files`}</span>
          </>
        )}
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} align="center" className="w-80 p-2">
        {boardId && itemId ? (
          <FileList files={files} boardId={boardId} itemId={itemId} onChange={onChange} />
        ) : null}
      </Popover>
    </>
  );
}

/** Lists, uploads and removes the files in one Files cell. Also used in the item panel. */
export function FileList({
  files,
  boardId,
  itemId,
  onChange,
}: {
  files: FileValue[];
  boardId: string;
  itemId: string;
  onChange: (value: FileValue[] | null) => void;
}) {
  const ask = useConfirm();
  const [uploading, setUploading] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(files);
  useLayoutEffect(() => {
    latest.current = files;
  });
  const toast = useToast();

  async function upload(list: FileList | null) {
    const chosen = [...(list ?? [])];
    if (!chosen.length) return;
    setUploading((n) => n + chosen.length);
    for (const f of chosen) {
      try {
        const saved = await uploadItemFile(boardId, itemId, f);
        const next = [...latest.current, saved];
        latest.current = next;
        onChange(next);
      } catch (e) {
        toast(e instanceof Error ? e.message : `Couldn't upload ${f.name}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  async function open(f: FileValue, download: boolean) {
    // Open the tab first so pop-up blockers allow it, then point it at the signed link.
    // ("noopener" would make window.open return null, so the opener is cut by hand.)
    const tab = download ? null : window.open("", "_blank");
    if (tab) tab.opener = null;
    try {
      const url = await fileUrl(f.path, download ? f.name : undefined);
      if (tab) tab.location.href = url;
      else if (download) window.location.assign(url); // attachment: downloads without leaving the page
      else toast("Allow pop-ups to open files in a new tab");
    } catch (e) {
      tab?.close();
      toast(e instanceof Error ? e.message : "Couldn't open the file");
    }
  }

  function remove(f: FileValue) {
    const next = latest.current.filter((x) => x.path !== f.path);
    latest.current = next;
    onChange(next.length ? next : null);
    void removeStoredFiles([f.path]);
  }

  return (
    <div>
      {files.length > 0 && (
        <ul className="mb-2 max-h-64 space-y-0.5 overflow-y-auto">
          {files.map((f) => (
            <li key={f.path} className="group/fl flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-wash">
              <FileText size={15} className="shrink-0 text-grey" />
              <button
                type="button"
                onClick={() => void open(f, false)}
                className="min-w-0 flex-1 truncate text-left text-sm hover:underline"
                title={f.name}
              >
                {f.name}
              </button>
              <span className="shrink-0 text-xs text-grey">{formatBytes(f.size)}</span>
              <button
                type="button"
                aria-label={`Download ${f.name}`}
                onClick={() => void open(f, true)}
                className="rounded p-0.5 text-grey hover:text-ink"
              >
                <Download size={14} />
              </button>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={async () => {
                  if (await ask({ title: `Remove "${f.name}"?`, message: "The file will be deleted.", confirmLabel: "Remove" })) remove(f);
                }}
                className="rounded p-0.5 text-grey hover:text-oxblood"
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Choose files to upload"
        onChange={(e) => {
          void upload(e.target.files);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={uploading > 0}
        className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-line px-3 py-2 text-sm text-grey hover:border-ink hover:text-ink disabled:opacity-60"
      >
        <Upload size={15} /> {uploading > 0 ? `Uploading ${uploading}…` : "Upload files"}
      </button>
      <p className="mt-1.5 text-center text-xs text-grey">Up to 10 MB each</p>
    </div>
  );
}
