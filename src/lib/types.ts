import type { Database } from "./supabase/database.types";

type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

export type ColumnType =
  | "status"
  | "person"
  | "date"
  | "text"
  | "number"
  | "checkbox"
  | "timeline"
  | "file"
  | "email"
  | "link"
  | "formula"
  | "connect"
  | "mirror"
  | "time";

/** Column types whose values are worked out from other data, never typed in or stored. */
export const COMPUTED_TYPES: ColumnType[] = ["formula", "mirror"];

/** One uploaded file in a Files cell. `path` is the object's key in the board-files bucket. */
export type FileValue = { path: string; name: string; size: number; type: string };

/** Timeline cell value: an inclusive date range, both YYYY-MM-DD. */
export type TimelineValue = { from: string; to: string };

/** Time tracking cell value: seconds logged, plus when the running timer started (if it's running). */
export type TimeValue = { total: number; since?: string };

export type StatusLabel = { id: string; text: string; color: string };

export type ColumnSettings = {
  /** status columns */
  labels?: StatusLabel[];
  /** number and formula columns */
  unit?: string;
  /** formula columns: an expression with column references as {column-id} */
  formula?: string;
  /** connect columns: the board whose items can be linked */
  board_id?: string;
  /** mirror columns: the connect column to follow, and the column to show from the linked board */
  connect?: string;
  column?: string;
};

export type ViewKind = "table" | "kanban" | "calendar" | "timeline" | "workload" | "form";

/** Workload view settings: whose work (a People column), how much each item weighs, and a weekly limit. */
export type WorkloadSettings = {
  column?: string;
  person?: string;
  /** A Numbers column to add up (hours, points); absent = count items. */
  effort?: string;
  /** Per person per week. */
  capacity?: number;
};

/** Which column each view is built from, shared by everyone on the board. */
export type ViewSettings = Partial<Record<Exclude<ViewKind, "table" | "form" | "workload">, { column?: string }>> & {
  workload?: WorkloadSettings;
};

export type Board = Omit<Row<"boards">, "view_settings"> & { view_settings: ViewSettings };
/** Trashed groups and items never reach the client (row-level security hides them). */
export type Group = Omit<Row<"groups">, "deleted_at">;
export type Workspace = Row<"workspaces">;
export type Profile = Row<"profiles">;

export type Column = Omit<Row<"board_columns">, "type" | "settings"> & {
  type: ColumnType;
  settings: ColumnSettings;
};

/** Values keyed by column id. Status: label id. Person: user ids. Date: YYYY-MM-DD. Timeline: range. File: list. */
export type ItemData = Record<
  string,
  string | number | boolean | string[] | TimelineValue | FileValue[] | TimeValue | null
>;

export type Item = Omit<Row<"items">, "data" | "deleted_at"> & { data: ItemData };

export type Member = Pick<Profile, "id" | "full_name" | "email" | "avatar_color">;

/** A workspace role, or "guest": someone invited to one board only. */
export type WorkspaceRole = Database["public"]["Enums"]["workspace_role"];
export type Role = WorkspaceRole | "guest";
/** What the signed-in person can do on a board. */
export type Access = "edit" | "view";
export type TrashEntry = Row<"trash"> & { kind: "item" | "group" | "board" | "doc" };

/** `item_id` is waiting on `depends_on`. */
export type Dependency = Row<"item_dependencies">;

export type ItemUpdate = Row<"item_updates"> & { author: Member | null };

export type NotificationKind = "mention" | "assigned" | "invited" | "automation" | "reminder" | "doc_mention" | "doc_comment";

// ---------------- Time and planning ----------------

export type Reminder = Row<"item_reminders">;

export type RepeatFreq = "daily" | "weekdays" | "weekly" | "monthly";
export type Recurrence = Omit<Row<"item_recurrences">, "freq"> & { freq: RepeatFreq };

/** A saved copy of the board's dates: item id to range. */
export type Baseline = Omit<Row<"board_baselines">, "ranges"> & { ranges: Record<string, TimelineValue> };

export const COLUMN_TYPES: { type: ColumnType; label: string; hint: string }[] = [
  { type: "status", label: "Status", hint: "Track progress with coloured labels" },
  { type: "person", label: "People", hint: "Assign owners" },
  { type: "date", label: "Date", hint: "Deadlines and milestones" },
  { type: "text", label: "Text", hint: "Notes and free text" },
  { type: "number", label: "Numbers", hint: "Budgets, estimates, counts" },
  { type: "checkbox", label: "Checkbox", hint: "Simple done / not done" },
  { type: "timeline", label: "Timeline", hint: "Start and end dates, for the Timeline view" },
  { type: "file", label: "Files", hint: "Attach documents and images" },
  { type: "email", label: "Email", hint: "Email addresses you can click to write to" },
  { type: "link", label: "Link", hint: "Web addresses" },
  { type: "formula", label: "Formula", hint: "Work out a number from other columns" },
  { type: "connect", label: "Connect boards", hint: "Link items on another board" },
  { type: "mirror", label: "Mirror", hint: "Show a column from connected items" },
  { type: "time", label: "Time tracking", hint: "A timer to log time spent" },
];

export const DEFAULT_WIDTH: Record<ColumnType, number> = {
  status: 150,
  person: 110,
  date: 140,
  text: 200,
  number: 120,
  checkbox: 100,
  timeline: 180,
  file: 160,
  email: 200,
  link: 200,
  formula: 140,
  connect: 200,
  mirror: 160,
  time: 140,
};

// ---------------- Forms ----------------

export type FormField = { column_id: string; label?: string; required?: boolean };

export type BoardForm = Omit<Row<"board_forms">, "fields"> & { fields: FormField[] };

/** Column types a public form can ask for. */
export const FORM_TYPES: ColumnType[] = ["text", "number", "status", "date", "checkbox", "timeline", "email", "link"];

// ---------------- Automations ----------------

export type AutomationTrigger =
  | { type: "item_created" }
  | { type: "value_changed"; column: string; to?: ItemData[string] }
  | { type: "date_arrives"; column: string };

export type AutomationAction =
  | { type: "set_value"; column: string; value: ItemData[string] | "$today" }
  | { type: "move_group"; group: string }
  | { type: "assign"; column: string; person: string }
  | { type: "notify"; people: string[]; column?: string; message: string };

export type Automation = Omit<Row<"automations">, "trigger" | "action"> & {
  trigger: AutomationTrigger;
  action: AutomationAction;
};

// ---------------- Dashboards ----------------

export type WidgetType = "number" | "chart" | "battery" | "deadlines";

/** Chart widgets can break items down by a column or by their group. */
export const BY_GROUP = "__group";

export type Widget = {
  id: string;
  type: WidgetType;
  title: string;
  /** Boards the widget reads from. */
  boards: string[];
  /** The column to use on each board, keyed by board id (BY_GROUP for groups; absent = count only). */
  columns: Record<string, string>;
  /** number widgets */
  agg?: "count" | "sum" | "avg";
  /** 1 = one grid cell wide, 2 = the full row */
  width?: 1 | 2;
};

export type Dashboard = Omit<Row<"dashboards">, "widgets"> & { widgets: Widget[] };
