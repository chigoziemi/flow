import { nextColor } from "./colors";
import type { ColumnType, ItemData, Member, StatusLabel } from "./types";
import { EMAIL_RE } from "./values";

/** One cell from a CSV or Excel file. Excel gives numbers, booleans and dates as such. */
export type RawCell = string | number | boolean | Date | null;

export const MAX_IMPORT_ROWS = 5000;

/** Splits CSV (or semicolon / tab separated) text into rows, honouring quotes. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const delimiter = [",", ";", "\t"].reduce((best, d) =>
    firstLine.split(d).length > firstLine.split(best).length ? d : best,
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  // Drop blank lines.
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
};

/** A date as YYYY-MM-DD, or null. Day-first (UK) for 03/04/2026. */
export function toIsoDate(v: RawCell): string | null {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return iso(y, +m[2], +m[1]);
  }
  // "15 Dec 2026", "December 15, 2026"
  if (/[a-z]{3}/i.test(s) && /\d{4}/.test(s)) {
    const t = Date.parse(`${s} 12:00 UTC`);
    if (!Number.isNaN(t)) {
      const d = new Date(t);
      return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
  }
  return null;
}

export function toNumber(v: RawCell): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/^[£$€¥]\s?/, "").replace(/[,\s]/g, "").replace(/%$/, "");
  if (!/^-?\d*\.?\d+(?:e[+-]?\d+)?$/i.test(s)) return null;
  return Number(s);
}

const YES = /^(yes|y|true|1|x|✓|✔|done|checked)$/i;
const NO = /^(no|n|false|0|)$/i;

export function toBool(v: RawCell): boolean | null {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v !== "string") return null;
  if (YES.test(v.trim())) return true;
  if (NO.test(v.trim())) return false;
  return null;
}

export function cellText(v: RawCell): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return toIsoDate(v) ?? "";
  return String(v).trim();
}

const STATUSY = /^(status|stage|state|priority|phase|progress)$/i;

/** The column type that best fits a header and its values. */
export function guessType(header: string, values: RawCell[]): ColumnType {
  const filled = values.filter((v) => cellText(v) !== "");
  if (filled.length === 0) return "text";
  const all = (fn: (v: RawCell) => boolean) => filled.every(fn);
  if (STATUSY.test(header.trim())) return "status";
  if (all((v) => typeof v === "boolean" || (typeof v === "string" && (YES.test(v.trim()) || NO.test(v.trim()))))) return "checkbox";
  if (all((v) => toIsoDate(v) !== null)) return "date";
  if (all((v) => toNumber(v) !== null)) return "number";
  if (all((v) => EMAIL_RE.test(cellText(v)))) return "email";
  if (all((v) => /^https?:\/\/\S+$/i.test(cellText(v)))) return "link";
  const distinct = new Set(filled.map((v) => cellText(v).toLowerCase()));
  if (filled.length >= 4 && distinct.size <= 6 && distinct.size < filled.length / 2 && [...distinct].every((d) => d.length <= 30)) {
    return "status";
  }
  return "text";
}

/** Status labels for the values of a new status column, in the order they first appear. */
export function labelsFor(values: RawCell[], existing: StatusLabel[] = []): StatusLabel[] {
  const labels = [...existing];
  for (const v of values) {
    const text = cellText(v).slice(0, 40);
    if (!text || labels.some((l) => l.text.toLowerCase() === text.toLowerCase())) continue;
    labels.push({ id: crypto.randomUUID().slice(0, 8), text, color: nextColor(labels.map((l) => l.color)) });
  }
  return labels;
}

/** Turns one imported cell into a value for a column of `type`. Null means empty or not convertible. */
export function convertCell(
  v: RawCell,
  type: ColumnType,
  opts: { labels?: StatusLabel[]; members?: Member[] } = {},
): ItemData[string] {
  const text = cellText(v);
  if (text === "" && typeof v !== "boolean") return null;
  switch (type) {
    case "number":
      return toNumber(v);
    case "date":
      return toIsoDate(v);
    case "checkbox":
      return toBool(v) ? true : null;
    case "status":
      return opts.labels?.find((l) => l.text.toLowerCase() === text.slice(0, 40).toLowerCase())?.id ?? null;
    case "email":
      return EMAIL_RE.test(text) ? text.slice(0, 254) : null;
    case "link":
      return /^https?:\/\/\S+$/i.test(text) ? text.slice(0, 2000) : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? `https://${text}` : null;
    case "person": {
      const ids = text
        .split(/[,;]/)
        .map((p) => p.trim().toLowerCase())
        .filter(Boolean)
        .flatMap((p) => opts.members?.find((m) => m.email?.toLowerCase() === p || m.full_name?.toLowerCase() === p)?.id ?? []);
      return ids.length ? [...new Set(ids)] : null;
    }
    case "timeline": {
      const [a, b] = text.split(/\s+(?:to|–|-)\s+/);
      const from = toIsoDate(a ?? "");
      const to = toIsoDate(b ?? a ?? "");
      return from && to && from <= to ? { from, to } : null;
    }
    case "text":
      return text.slice(0, 2000);
    default:
      return null;
  }
}

/** Column types an import can create or fill. */
export const IMPORT_TYPES: ColumnType[] = ["text", "status", "number", "date", "checkbox", "person", "email", "link", "timeline"];
