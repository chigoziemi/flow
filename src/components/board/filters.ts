import { addDays, isIsoDate, startOfWeek, todayIso } from "@/lib/dates";
import type { Column, ColumnType, Group, Item, Member } from "@/lib/types";
import { asTimeline } from "./cells";
import { asFiles, asPeople } from "@/lib/values";
import type { Computed } from "@/lib/computed";

/** A filter or sort can target a column, the item name, or the item's group. */
export type FieldType = ColumnType | "name" | "group";

export type Condition =
  | "contains"
  | "not_contains"
  | "is"
  | "is_not"
  | "empty"
  | "not_empty"
  | "on"
  | "before"
  | "after"
  | "overdue"
  | "this_week"
  | "today"
  | "eq"
  | "neq"
  | "gt"
  | "lt"
  | "checked"
  | "unchecked";

/** What kind of value a condition needs. */
export type ValueKind = "none" | "text" | "number" | "date" | "label" | "person" | "group";

export type FilterRule = { id: string; field: string; cond: Condition; value?: string };
export type SortRule = { field: string; dir: "asc" | "desc" };

export type Field = { id: string; title: string; type: FieldType; column?: Column };

const EMPTY: [Condition, string, ValueKind][] = [
  ["empty", "is empty", "none"],
  ["not_empty", "is not empty", "none"],
];

export const CONDITIONS: Record<FieldType, [Condition, string, ValueKind][]> = {
  name: [
    ["contains", "contains", "text"],
    ["not_contains", "doesn't contain", "text"],
  ],
  text: [["contains", "contains", "text"], ["not_contains", "doesn't contain", "text"], ...EMPTY],
  status: [["is", "is", "label"], ["is_not", "is not", "label"], ...EMPTY],
  person: [["is", "includes", "person"], ["is_not", "doesn't include", "person"], ...EMPTY],
  group: [
    ["is", "is", "group"],
    ["is_not", "is not", "group"],
  ],
  date: [
    ["overdue", "is overdue", "none"],
    ["today", "is today", "none"],
    ["this_week", "is this week", "none"],
    ["on", "is on", "date"],
    ["before", "is before", "date"],
    ["after", "is after", "date"],
    ...EMPTY,
  ],
  timeline: [
    ["today", "includes today", "none"],
    ["this_week", "overlaps this week", "none"],
    ["overdue", "ended before today", "none"],
    ["before", "ends before", "date"],
    ["after", "starts after", "date"],
    ...EMPTY,
  ],
  number: [
    ["eq", "=", "number"],
    ["neq", "≠", "number"],
    ["gt", ">", "number"],
    ["lt", "<", "number"],
    ...EMPTY,
  ],
  checkbox: [
    ["checked", "is checked", "none"],
    ["unchecked", "is not checked", "none"],
  ],
  email: [["contains", "contains", "text"], ["not_contains", "doesn't contain", "text"], ...EMPTY],
  link: [["contains", "contains", "text"], ["not_contains", "doesn't contain", "text"], ...EMPTY],
  file: [
    ["not_empty", "has files", "none"],
    ["empty", "has no files", "none"],
  ],
  formula: [
    ["eq", "=", "number"],
    ["neq", "≠", "number"],
    ["gt", ">", "number"],
    ["lt", "<", "number"],
    ["contains", "contains", "text"],
    ...EMPTY,
  ],
  time: [
    ["gt", "more than (hours)", "number"],
    ["lt", "less than (hours)", "number"],
    ...EMPTY,
  ],
  connect: [["contains", "contains", "text"], ["not_contains", "doesn't contain", "text"], ...EMPTY],
  mirror: [["contains", "contains", "text"], ["not_contains", "doesn't contain", "text"], ...EMPTY],
};

const COMPUTED_FIELDS: FieldType[] = ["formula", "time", "connect", "mirror"];

/** A field's raw value; computed columns are worked out through `computed`. */
function rawValue(item: Item, field: Field, computed?: Computed) {
  if (field.type === "name") return item.name;
  if (field.type === "group") return item.group_id;
  if (COMPUTED_FIELDS.includes(field.type)) return field.column && computed ? computed.plain(item, field.column) : null;
  return item.data[field.id];
}

export function fieldsFor(columns: Column[], itemLabel: string): Field[] {
  return [
    { id: "name", title: itemLabel, type: "name" },
    { id: "group", title: "Group", type: "group" },
    ...columns.map((c) => ({ id: c.id, title: c.title, type: c.type as FieldType, column: c })),
  ];
}

export function valueKind(field: Field | undefined, cond: Condition): ValueKind {
  if (!field) return "none";
  return CONDITIONS[field.type].find(([c]) => c === cond)?.[2] ?? "none";
}

function isEmptyValue(v: unknown) {
  return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
}

/** Is a rule complete enough to apply? Half-filled rules are ignored, not treated as "match nothing". */
export function isActive(rule: FilterRule, fields: Field[]) {
  const kind = valueKind(
    fields.find((f) => f.id === rule.field),
    rule.cond,
  );
  return kind === "none" || (rule.value !== undefined && rule.value !== "");
}

export function matches(item: Item, rule: FilterRule, field: Field | undefined, computed?: Computed): boolean {
  if (!field) return true;
  const today = todayIso();
  const weekStart = startOfWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const raw = rawValue(item, field, computed);
  const v = rule.value ?? "";

  if (rule.cond === "empty") return isEmptyValue(field.type === "timeline" ? asTimeline(raw) : raw);
  if (rule.cond === "not_empty") return !isEmptyValue(field.type === "timeline" ? asTimeline(raw) : raw);

  switch (field.type) {
    case "name":
    case "text":
    case "email":
    case "link":
    case "connect":
    case "mirror": {
      const has = String(raw ?? "").toLowerCase().includes(v.toLowerCase());
      return rule.cond === "contains" ? has : !has;
    }
    case "formula":
    case "time": {
      if (rule.cond === "contains") return String(raw ?? "").toLowerCase().includes(v.toLowerCase());
      if (typeof raw !== "number") return false;
      const n = Number(v);
      if (rule.cond === "eq") return raw === n;
      if (rule.cond === "neq") return raw !== n;
      if (rule.cond === "gt") return raw > n;
      return raw < n;
    }
    case "status":
    case "group":
      return rule.cond === "is" ? raw === v : raw !== v;
    case "person": {
      const has = asPeople(raw).includes(v);
      return rule.cond === "is" ? has : !has;
    }
    case "checkbox":
      return rule.cond === "checked" ? raw === true : raw !== true;
    case "number": {
      if (typeof raw !== "number") return false;
      const n = Number(v);
      if (rule.cond === "eq") return raw === n;
      if (rule.cond === "neq") return raw !== n;
      if (rule.cond === "gt") return raw > n;
      return raw < n;
    }
    case "date": {
      if (!isIsoDate(raw)) return false;
      if (rule.cond === "overdue") return raw < today;
      if (rule.cond === "today") return raw === today;
      if (rule.cond === "this_week") return raw >= weekStart && raw <= weekEnd;
      if (rule.cond === "on") return raw === v;
      if (rule.cond === "before") return raw < v;
      return raw > v;
    }
    case "timeline": {
      const r = asTimeline(raw);
      if (!r) return false;
      if (rule.cond === "today") return r.from <= today && r.to >= today;
      if (rule.cond === "this_week") return r.from <= weekEnd && r.to >= weekStart;
      if (rule.cond === "overdue") return r.to < today;
      if (rule.cond === "before") return r.to < v;
      return r.from > v;
    }
    case "file":
      return true;
  }
}

/** Sort key for a field: [isEmpty, comparable]. Empty values always sort last. */
function sortKey(
  item: Item,
  field: Field,
  members: Member[],
  groups: Group[],
  computed?: Computed,
): [boolean, string | number] {
  const raw = rawValue(item, field, computed);
  switch (field.type) {
    case "formula":
    case "time":
    case "mirror":
      return [isEmptyValue(raw), typeof raw === "number" ? raw : String(raw ?? "").toLowerCase()];
    case "name":
    case "text":
    case "email":
    case "link":
    case "connect":
      return [isEmptyValue(raw), String(raw ?? "").toLowerCase()];
    case "group": {
      const g = groups.find((x) => x.id === raw);
      return [!g, g?.position ?? 0];
    }
    case "status": {
      const i = (field.column?.settings.labels ?? []).findIndex((l) => l.id === raw);
      return [i < 0, i];
    }
    case "person": {
      const first = members.find((m) => m.id === asPeople(raw)[0]);
      return [!first, (first?.full_name || first?.email || "").toLowerCase()];
    }
    case "date":
      return [!isIsoDate(raw), isIsoDate(raw) ? raw : ""];
    case "timeline": {
      const r = asTimeline(raw);
      return [!r, r?.from ?? ""];
    }
    case "number":
      return [typeof raw !== "number", typeof raw === "number" ? raw : 0];
    case "checkbox":
      return [false, raw === true ? 0 : 1];
    case "file": {
      const n = asFiles(raw).length;
      return [n === 0, n];
    }
  }
}

export function makeComparator(
  sorts: SortRule[],
  fields: Field[],
  members: Member[],
  groups: Group[],
  computed?: Computed,
) {
  const active = sorts
    .map((s) => ({ ...s, field: fields.find((f) => f.id === s.field) }))
    .filter((s): s is SortRule & { field: Field } => Boolean(s.field));
  if (!active.length) return null;
  return (a: Item, b: Item) => {
    for (const s of active) {
      const [ea, ka] = sortKey(a, s.field, members, groups, computed);
      const [eb, kb] = sortKey(b, s.field, members, groups, computed);
      if (ea !== eb) return ea ? 1 : -1; // empties last, whatever the direction
      if (ka === kb) continue;
      const cmp = typeof ka === "number" && typeof kb === "number" ? ka - kb : String(ka).localeCompare(String(kb));
      return s.dir === "asc" ? cmp : -cmp;
    }
    return a.position - b.position;
  };
}
