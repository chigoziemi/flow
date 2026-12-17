"use client";

import { ArrowDownUp, Filter, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { colorVar } from "@/lib/colors";
import type { Group, Member } from "@/lib/types";
import { Popover } from "../ui/popover";
import { CONDITIONS, isActive, valueKind, type Condition, type Field, type FilterRule, type SortRule } from "./filters";

const select =
  "h-8 min-w-0 rounded-md border border-line bg-paper px-2 text-sm outline-none focus:border-ink";

function ToolbarButton({
  icon,
  label,
  count,
  onClick,
  ref,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  onClick: () => void;
  ref: React.Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm sm:py-1 ${
        count ? "border-ink bg-wash" : "border-transparent hover:border-line"
      }`}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
      {count > 0 && <span className="rounded-full bg-ink px-1.5 text-xs leading-5 text-paper">{count}</span>}
    </button>
  );
}

// ---------------- Filter ----------------

export function FilterButton({
  fields,
  rules,
  onChange,
  members,
  groups,
}: {
  fields: Field[];
  rules: FilterRule[];
  onChange: (rules: FilterRule[]) => void;
  members: Member[];
  groups: Group[];
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const activeCount = rules.filter((r) => isActive(r, fields)).length;

  function add() {
    const field = fields.find((f) => f.type === "status") ?? fields[0];
    onChange([...rules, { id: crypto.randomUUID(), field: field.id, cond: CONDITIONS[field.type][0][0] }]);
  }
  function update(id: string, patch: Partial<FilterRule>) {
    onChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  return (
    <>
      <ToolbarButton
        ref={anchor}
        icon={<Filter size={15} className="text-grey" />}
        label="Filter"
        count={activeCount}
        onClick={() => {
          if (!open && rules.length === 0) add();
          setOpen((o) => !o);
        }}
      />
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} className="w-[560px] max-w-[calc(100vw-16px)] p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-medium">Show items where</p>
          {rules.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="text-xs text-grey hover:text-ink">
              Clear all
            </button>
          )}
        </div>
        <div className="space-y-2">
          {rules.map((rule, i) => {
            const field = fields.find((f) => f.id === rule.field);
            const kind = valueKind(field, rule.cond);
            return (
              <div key={rule.id} className="flex flex-wrap items-center gap-2 border-b border-line pb-2 last:border-0 last:pb-0 sm:flex-nowrap sm:border-0 sm:pb-0">
                <span className="w-10 shrink-0 text-xs text-grey sm:text-right">{i === 0 ? "Where" : "and"}</span>
                <select
                  aria-label="Column"
                  value={rule.field}
                  onChange={(e) => {
                    const f = fields.find((x) => x.id === e.target.value)!;
                    update(rule.id, { field: f.id, cond: CONDITIONS[f.type][0][0], value: undefined });
                  }}
                  className={`${select} min-w-0 flex-1 sm:w-36 sm:flex-none`}
                >
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Condition"
                  value={rule.cond}
                  onChange={(e) => update(rule.id, { cond: e.target.value as Condition })}
                  className={`${select} min-w-0 flex-1 sm:w-36 sm:flex-none`}
                >
                  {field &&
                    CONDITIONS[field.type].map(([c, label]) => (
                      <option key={c} value={c}>
                        {label}
                      </option>
                    ))}
                </select>
                <div className="min-w-0 basis-[calc(100%-2.5rem)] sm:basis-auto sm:flex-1">
                  <ValueInput
                    kind={kind}
                    field={field}
                    value={rule.value ?? ""}
                    onChange={(value) => update(rule.id, { value })}
                    members={members}
                    groups={groups}
                  />
                </div>
                <button
                  type="button"
                  aria-label="Remove filter"
                  onClick={() => onChange(rules.filter((r) => r.id !== rule.id))}
                  className="rounded p-1 text-grey hover:bg-wash hover:text-oxblood"
                >
                  <X size={15} />
                </button>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={add}
          className="mt-3 flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-link hover:bg-wash"
        >
          <Plus size={14} /> Add filter
        </button>
      </Popover>
    </>
  );
}

function ValueInput({
  kind,
  field,
  value,
  onChange,
  members,
  groups,
}: {
  kind: ReturnType<typeof valueKind>;
  field: Field | undefined;
  value: string;
  onChange: (v: string) => void;
  members: Member[];
  groups: Group[];
}) {
  const cls = `${select} w-full`;
  if (kind === "none") return null;
  if (kind === "text" || kind === "number" || kind === "date") {
    return (
      <input
        aria-label="Value"
        type={kind}
        value={value}
        step={kind === "number" ? "any" : undefined}
        placeholder={kind === "text" ? "Type to filter" : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={cls}
      />
    );
  }
  const options =
    kind === "label"
      ? (field?.column?.settings.labels ?? []).map((l) => ({ id: l.id, label: l.text || "(no name)", color: l.color }))
      : kind === "person"
        ? members.map((m) => ({ id: m.id, label: m.full_name || m.email || "Someone", color: undefined }))
        : groups.map((g) => ({ id: g.id, label: g.title, color: g.color }));
  const current = options.find((o) => o.id === value);
  return (
    <div className="flex items-center gap-1.5">
      {current?.color && <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: colorVar(current.color) }} />}
      <select aria-label="Value" value={value} onChange={(e) => onChange(e.target.value)} className={cls}>
        <option value="">Choose…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---------------- Sort ----------------

export function SortButton({
  fields,
  sorts,
  onChange,
}: {
  fields: Field[];
  sorts: SortRule[];
  onChange: (sorts: SortRule[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const unused = fields.filter((f) => !sorts.some((s) => s.field === f.id));

  function add() {
    const f = unused.find((x) => x.type === "date" || x.type === "timeline") ?? unused[0];
    if (f) onChange([...sorts, { field: f.id, dir: "asc" }]);
  }

  return (
    <>
      <ToolbarButton
        ref={anchor}
        icon={<ArrowDownUp size={15} className="text-grey" />}
        label="Sort"
        count={sorts.length}
        onClick={() => {
          if (!open && sorts.length === 0) add();
          setOpen((o) => !o);
        }}
      />
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} className="w-[420px] max-w-[calc(100vw-16px)] p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-medium">Sort items in each group by</p>
          {sorts.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="text-xs text-grey hover:text-ink">
              Clear
            </button>
          )}
        </div>
        <div className="space-y-2">
          {sorts.map((s, i) => (
            <div key={s.field} className="flex items-center gap-2">
              <span className="w-10 shrink-0 text-right text-xs text-grey">{i === 0 ? "By" : "then"}</span>
              <select
                aria-label="Sort column"
                value={s.field}
                onChange={(e) => onChange(sorts.map((x, j) => (j === i ? { ...x, field: e.target.value } : x)))}
                className={`${select} flex-1`}
              >
                {fields
                  .filter((f) => f.id === s.field || !sorts.some((x) => x.field === f.id))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
              </select>
              <select
                aria-label="Direction"
                value={s.dir}
                onChange={(e) => onChange(sorts.map((x, j) => (j === i ? { ...x, dir: e.target.value as SortRule["dir"] } : x)))}
                className={`${select} w-32 sm:w-36`}
              >
                <option value="asc">Ascending</option>
                <option value="desc">Descending</option>
              </select>
              <button
                type="button"
                aria-label="Remove sort"
                onClick={() => onChange(sorts.filter((_, j) => j !== i))}
                className="rounded p-1 text-grey hover:bg-wash hover:text-oxblood"
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
        {unused.length > 0 && (
          <button
            type="button"
            onClick={add}
            className="mt-3 flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-link hover:bg-wash"
          >
            <Plus size={14} /> Add sort
          </button>
        )}
        <p className="mt-2 border-t border-line pt-2 text-xs text-grey">Drag and drop is paused while sorting.</p>
      </Popover>
    </>
  );
}
