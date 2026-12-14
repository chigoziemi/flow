import type { Database } from "./supabase/database.types";

type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

export type ColumnType = "status" | "person" | "date" | "text" | "number" | "checkbox" | "timeline";

/** Timeline cell value: an inclusive date range, both YYYY-MM-DD. */
export type TimelineValue = { from: string; to: string };

export type StatusLabel = { id: string; text: string; color: string };

export type ColumnSettings = {
  /** status columns */
  labels?: StatusLabel[];
  /** number columns */
  unit?: string;
};

export type ViewKind = "table" | "kanban" | "calendar" | "timeline";

/** Which column each view is built from, shared by everyone on the board. */
export type ViewSettings = Partial<Record<Exclude<ViewKind, "table">, { column?: string }>>;

export type Board = Omit<Row<"boards">, "view_settings"> & { view_settings: ViewSettings };
export type Group = Row<"groups">;
export type Workspace = Row<"workspaces">;
export type Profile = Row<"profiles">;

export type Column = Omit<Row<"board_columns">, "type" | "settings"> & {
  type: ColumnType;
  settings: ColumnSettings;
};

/** Values keyed by column id. Status: label id. Person: user ids. Date: YYYY-MM-DD. Timeline: range. */
export type ItemData = Record<string, string | number | boolean | string[] | TimelineValue | null>;

export type Item = Omit<Row<"items">, "data"> & { data: ItemData };

export type Member = Pick<Profile, "id" | "full_name" | "email" | "avatar_color">;

export type Role = Database["public"]["Enums"]["workspace_role"];

export type ItemUpdate = Row<"item_updates"> & { author: Member | null };

export type NotificationKind = "mention" | "assigned" | "invited";

export const COLUMN_TYPES: { type: ColumnType; label: string; hint: string }[] = [
  { type: "status", label: "Status", hint: "Track progress with coloured labels" },
  { type: "person", label: "People", hint: "Assign owners" },
  { type: "date", label: "Date", hint: "Deadlines and milestones" },
  { type: "text", label: "Text", hint: "Notes and free text" },
  { type: "number", label: "Numbers", hint: "Budgets, estimates, counts" },
  { type: "checkbox", label: "Checkbox", hint: "Simple done / not done" },
  { type: "timeline", label: "Timeline", hint: "Start and end dates, for the Timeline view" },
];

export const DEFAULT_WIDTH: Record<ColumnType, number> = {
  status: 150,
  person: 110,
  date: 140,
  text: 200,
  number: 120,
  checkbox: 100,
  timeline: 180,
};
