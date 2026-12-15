import { daysBetween, formatDate, isIsoDate, todayIso } from "./dates";
import { dayNumber, evaluate, FormulaError, parseFormula, type FormulaValue } from "./formula";
import type { Column, Item, Member, TimeValue } from "./types";
import { asPeople } from "./values";

/** Items and columns of the boards that connect columns point at. */
export type Linked = { boards: { id: string; name: string }[]; columns: Column[]; items: Item[] };

export const NO_LINKED: Linked = { boards: [], columns: [], items: [] };

// ---------------- Time tracking ----------------

export function asTime(v: unknown): TimeValue | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const t = v as Partial<TimeValue>;
  if (typeof t.total !== "number") return null;
  return { total: t.total, since: typeof t.since === "string" ? t.since : undefined };
}

/** Seconds logged so far, counting a running timer up to `now`. */
export function timeSeconds(v: unknown, now = Date.now()) {
  const t = asTime(v);
  if (!t) return 0;
  const running = t.since ? Math.max(0, Math.floor((now - Date.parse(t.since)) / 1000)) : 0;
  return t.total + running;
}

/** 0:05, 1:30:00 — hours:minutes, with seconds while a timer runs. */
export function formatDuration(seconds: number, withSeconds = false) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = String(m).padStart(2, "0");
  return withSeconds ? `${h}:${mm}:${String(s).padStart(2, "0")}` : `${h}h ${mm}m`;
}

// ---------------- Connect ----------------

export function asIds(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

// ---------------- The resolver ----------------

export type Computed = ReturnType<typeof makeComputed>;

/**
 * Works out the values that aren't stored: formulas, connected items, mirrors and running
 * timers. One per render of a board; results are cached until the data changes.
 */
export function makeComputed(ownColumns: Column[], ownItems: Item[], linked: Linked, members: Member[]) {
  const columns = new Map<string, Column>();
  for (const c of [...linked.columns, ...ownColumns]) columns.set(c.id, c);
  const items = new Map<string, Item>();
  for (const i of [...linked.items, ...ownItems]) items.set(i.id, i);
  const boardNames = new Map(linked.boards.map((b) => [b.id, b.name]));
  const today = todayIso();
  const parsed = new Map<string, ReturnType<typeof parseFormula> | FormulaError>();
  const cache = new Map<string, { value: FormulaValue; error?: string }>();
  const busy = new Set<string>();

  function linkedItems(item: Item, connect: Column | undefined): Item[] {
    if (!connect || connect.type !== "connect") return [];
    return asIds(item.data[connect.id]).flatMap((id) => {
      const it = items.get(id);
      return it ? [it] : [];
    });
  }

  function mirror(item: Item, column: Column) {
    const connect = column.settings.connect ? columns.get(column.settings.connect) : undefined;
    const target = column.settings.column ? columns.get(column.settings.column) : undefined;
    const linkedTo = linkedItems(item, connect);
    return { target, items: linkedTo };
  }

  /** A cell's value as a formula sees it: a number, some text, or empty. */
  function refValue(item: Item, column: Column): FormulaValue {
    const v = item.data[column.id];
    switch (column.type) {
      case "number":
        return typeof v === "number" ? v : null;
      case "checkbox":
        return v === true ? 1 : 0;
      case "date":
        return isIsoDate(v) ? dayNumber(v) : null;
      case "timeline": {
        const r = v && typeof v === "object" && "from" in v ? (v as { from: string; to: string }) : null;
        return r && isIsoDate(r.from) && isIsoDate(r.to) ? daysBetween(r.from, r.to) + 1 : null;
      }
      case "time":
        return asTime(v) ? Math.round((timeSeconds(v) / 3600) * 100) / 100 : null;
      case "status":
        return column.settings.labels?.find((l) => l.id === v)?.text ?? null;
      case "person":
        return asPeople(v).length;
      case "connect":
        return asIds(v).length;
      case "formula":
        return formula(item, column).value;
      case "mirror": {
        const m = mirror(item, column);
        if (!m.target) return null;
        const vals = m.items.map((i) => refValue(i, m.target!));
        if (vals.every((x) => typeof x === "number" || x === null) && vals.some((x) => x !== null)) {
          return vals.reduce<number>((s, x) => s + (x ?? 0), 0);
        }
        return vals.filter((x) => x !== null && x !== "").join(", ") || null;
      }
      case "text":
      case "email":
      case "link":
        return typeof v === "string" ? v : null;
      default:
        return null;
    }
  }

  function formula(item: Item, column: Column): { value: FormulaValue; error?: string } {
    const key = `${item.id}:${column.id}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const src = column.settings.formula?.trim();
    if (!src) return { value: null };
    if (busy.has(key)) return { value: null, error: "This formula refers to itself." };

    let tree = parsed.get(column.id);
    if (!tree) {
      try {
        tree = parseFormula(src);
      } catch (e) {
        tree = e instanceof FormulaError ? e : new FormulaError("This formula can't be read.");
      }
      parsed.set(column.id, tree);
    }
    let result: { value: FormulaValue; error?: string };
    if (tree instanceof FormulaError) result = { value: null, error: tree.message };
    else {
      busy.add(key);
      try {
        let seen = 0;
        let filled = 0;
        const value = evaluate(
          tree,
          (id) => {
            const c = columns.get(id);
            if (!c) throw new FormulaError("A column this formula uses was deleted.");
            seen++;
            const v = refValue(item, c);
            if (v !== null && v !== "" && !(c.type === "checkbox" && v === 0)) filled++;
            return v;
          },
          today,
        );
        // A formula over nothing but empty cells shows nothing, not 0.
        const empty = seen > 0 && filled === 0;
        result = {
          value: empty ? null : typeof value === "number" && !Number.isFinite(value) ? null : value,
        };
      } catch (e) {
        result = { value: null, error: e instanceof FormulaError ? e.message : "This formula can't be worked out." };
      } finally {
        busy.delete(key);
      }
    }
    cache.set(key, result);
    return result;
  }

  /** Display text for a mirror: label names, a total, dates, or a list. */
  function mirrorText(item: Item, column: Column): string {
    const m = mirror(item, column);
    const t = m.target;
    if (!t || m.items.length === 0) return "";
    const raw = m.items.map((i) => i.data[t.id]);
    switch (t.type) {
      case "status":
        return [...new Set(raw.flatMap((v) => t.settings.labels?.find((l) => l.id === v)?.text ?? []))].join(", ");
      case "date":
        return raw.filter(isIsoDate).sort().map(formatDate).join(", ");
      case "person": {
        const names = [...new Set(raw.flatMap(asPeople))].map((id) => {
          const p = members.find((x) => x.id === id);
          return p?.full_name || p?.email || "Someone";
        });
        return names.join(", ");
      }
      case "checkbox":
        return `${raw.filter((v) => v === true).length} of ${raw.length}`;
      case "time":
        return formatDuration(m.items.reduce((s, i) => s + timeSeconds(i.data[t.id]), 0));
      default: {
        const v = refValue(item, column);
        return v === null ? "" : typeof v === "number" ? formatPlain(v) : v;
      }
    }
  }

  /** One comparable value per cell, for filters, sorting and CSV export. */
  function plain(item: Item, column: Column): string | number | null {
    switch (column.type) {
      case "formula":
        return formula(item, column).value;
      case "time":
        return asTime(item.data[column.id]) ? Math.round((timeSeconds(item.data[column.id]) / 3600) * 100) / 100 : null;
      case "connect":
        return linkedItems(item, column).map((i) => i.name).join(", ") || null;
      case "mirror": {
        const v = refValue(item, column);
        return typeof v === "number" ? v : mirrorText(item, column) || null;
      }
      default:
        return null;
    }
  }

  return {
    formula,
    linkedItems,
    mirror,
    mirrorText,
    plain,
    boardName: (id: string | undefined) => (id ? boardNames.get(id) : undefined),
    column: (id: string | undefined) => (id ? columns.get(id) : undefined),
  };
}

function formatPlain(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

/** A value as a cell shows it (numbers rounded, with the column's unit). */
export function formatFormula(v: FormulaValue, unit?: string) {
  if (v === null) return "";
  if (typeof v === "string") return v;
  const text = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(v);
  return unit ? `${unit}${text}` : text;
}
