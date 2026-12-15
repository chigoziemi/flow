import type { Column, Group, Item, Member } from "@/lib/types";
import { asFiles, asPeople } from "@/lib/values";
import { asTimeline } from "./cells";
import type { Computed } from "@/lib/computed";

/** A spreadsheet-friendly version of one cell: ISO dates, raw numbers, names instead of ids. */
function cellText(column: Column, value: unknown, members: Member[]): string {
  if (value === null || value === undefined) return "";
  switch (column.type) {
    case "status":
      return column.settings.labels?.find((l) => l.id === value)?.text ?? "";
    case "person":
      return asPeople(value)
        .map((id) => {
          const m = members.find((x) => x.id === id);
          return m?.full_name || m?.email || "";
        })
        .filter(Boolean)
        .join(", ");
    case "timeline": {
      const r = asTimeline(value);
      return r ? `${r.from} to ${r.to}` : "";
    }
    case "checkbox":
      return value === true ? "Yes" : "";
    case "file":
      return asFiles(value)
        .map((f) => f.name)
        .join(", ");
    default:
      return String(value);
  }
}

function escape(text: string) {
  // Spreadsheets run cells that start with these as formulas; a leading ' keeps them as text.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Downloads the board as a CSV file, one row per item, in board order. */
export function exportCsv(opts: {
  name: string;
  itemLabel: string;
  columns: Column[];
  groups: Group[];
  itemsByGroup: Map<string, Item[]>;
  members: Member[];
  computed?: Computed;
}) {
  const { name, itemLabel, columns, groups, itemsByGroup, members, computed } = opts;
  const text = (c: Column, it: Item) => {
    // Formulas, timers (in hours), links and mirrors are exported as they're worked out.
    if (computed && (c.type === "formula" || c.type === "time" || c.type === "connect" || c.type === "mirror")) {
      const v = computed.plain(it, c);
      return v === null ? "" : String(v);
    }
    return cellText(c, it.data[c.id], members);
  };
  const rows = [["Group", itemLabel, ...columns.map((c) => c.title)]];
  for (const g of groups) {
    for (const it of itemsByGroup.get(g.id) ?? []) {
      rows.push([g.title, it.name, ...columns.map((c) => text(c, it))]);
    }
  }
  const csv = "﻿" + rows.map((r) => r.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "board"}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
