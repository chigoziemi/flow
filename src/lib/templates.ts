import type { ColumnType, StatusLabel } from "./types";

/**
 * Board templates. Values in items use column keys; dates are days from today
 * ("+3", "-2") and "$me" is the person creating the board, so a fresh board
 * always looks current.
 */
type TemplateValue = string | number | boolean | string[] | { from: string; to: string };

export type Template = {
  id: string;
  name: string;
  description: string;
  item_label: string;
  columns: { key: string; title: string; type: ColumnType; width?: number; settings?: { labels?: StatusLabel[]; unit?: string } }[];
  groups: { title: string; color: string }[];
  items: { group: number; name: string; data?: Record<string, TemplateValue> }[];
  views?: Partial<Record<"kanban" | "calendar" | "timeline", { column: string }>>;
  /** Automations, with column keys and group indexes in place of ids. */
  automations?: {
    trigger: { type: "value_changed"; column: string; to?: string } | { type: "item_created" };
    action: { type: "move_group"; group: number } | { type: "assign"; column: string; person: "$me" } | { type: "set_value"; column: string; value: string };
  }[];
};

const L = (id: string, text: string, color: string): StatusLabel => ({ id, text, color });

export const TEMPLATES: Template[] = [
  {
    id: "starter",
    name: "Starter board",
    description: "Owner, status, due date and priority. A good place to begin.",
    item_label: "Item",
    columns: [],
    groups: [],
    items: [],
  },
  {
    id: "project",
    name: "Project plan",
    description: "Phases, owners and a timeline you can see as a Gantt chart.",
    item_label: "Task",
    columns: [
      { key: "owner", title: "Owner", type: "person", width: 110 },
      {
        key: "status",
        title: "Status",
        type: "status",
        settings: { labels: [L("todo", "Not started", "sand"), L("working", "Working on it", "ochre"), L("stuck", "Stuck", "oxblood"), L("done", "Done", "sage")] },
      },
      { key: "timeline", title: "Timeline", type: "timeline", width: 180 },
      {
        key: "priority",
        title: "Priority",
        type: "status",
        width: 130,
        settings: { labels: [L("high", "High", "plum"), L("medium", "Medium", "slate"), L("low", "Low", "steel")] },
      },
      { key: "budget", title: "Budget", type: "number", width: 120, settings: { unit: "£" } },
    ],
    groups: [
      { title: "Planning", color: "slate" },
      { title: "Delivery", color: "ochre" },
      { title: "Launch", color: "sage" },
    ],
    items: [
      { group: 0, name: "Agree goals and scope", data: { owner: ["$me"], status: "done", timeline: { from: "-6", to: "-3" }, priority: "high" } },
      { group: 0, name: "Draft the project brief", data: { owner: ["$me"], status: "working", timeline: { from: "-2", to: "+2" }, priority: "high", budget: 500 } },
      { group: 1, name: "Build the first version", data: { status: "todo", timeline: { from: "+3", to: "+14" }, priority: "medium", budget: 4000 } },
      { group: 1, name: "Review with stakeholders", data: { status: "todo", timeline: { from: "+15", to: "+17" }, priority: "medium" } },
      { group: 2, name: "Launch and announce", data: { status: "todo", timeline: { from: "+20", to: "+21" }, priority: "low", budget: 1200 } },
    ],
    views: { kanban: { column: "status" }, timeline: { column: "timeline" } },
  },
  {
    id: "content",
    name: "Content calendar",
    description: "Plan posts from idea to published, with a calendar of publish dates.",
    item_label: "Post",
    columns: [
      { key: "writer", title: "Writer", type: "person", width: 110 },
      {
        key: "stage",
        title: "Stage",
        type: "status",
        settings: {
          labels: [L("idea", "Idea", "sand"), L("writing", "Writing", "ochre"), L("editing", "Editing", "plum"), L("scheduled", "Scheduled", "slate"), L("published", "Published", "sage")],
        },
      },
      {
        key: "channel",
        title: "Channel",
        type: "status",
        width: 130,
        settings: { labels: [L("blog", "Blog", "teal"), L("newsletter", "Newsletter", "terracotta"), L("social", "Social", "rose")] },
      },
      { key: "date", title: "Publish date", type: "date" },
      { key: "link", title: "Link", type: "link" },
    ],
    groups: [
      { title: "This month", color: "teal" },
      { title: "Ideas", color: "sand" },
    ],
    items: [
      { group: 0, name: "Behind the scenes: how we plan", data: { writer: ["$me"], stage: "editing", channel: "blog", date: "+3" } },
      { group: 0, name: "Monthly round-up", data: { stage: "writing", channel: "newsletter", date: "+9" } },
      { group: 0, name: "Customer story", data: { stage: "scheduled", channel: "social", date: "+1" } },
      { group: 1, name: "Five tips for calmer weeks", data: { stage: "idea", channel: "blog" } },
    ],
    views: { kanban: { column: "stage" }, calendar: { column: "date" } },
  },
  {
    id: "bugs",
    name: "Bug tracker",
    description: "Report, triage and fix bugs. Fixed bugs move to their own group.",
    item_label: "Bug",
    columns: [
      { key: "assignee", title: "Assignee", type: "person", width: 110 },
      {
        key: "status",
        title: "Status",
        type: "status",
        settings: {
          labels: [L("new", "New", "slate"), L("progress", "In progress", "ochre"), L("review", "In review", "plum"), L("fixed", "Fixed", "sage"), L("wontfix", "Won't fix", "sand")],
        },
      },
      {
        key: "severity",
        title: "Severity",
        type: "status",
        width: 130,
        settings: { labels: [L("critical", "Critical", "oxblood"), L("high", "High", "terracotta"), L("medium", "Medium", "ochre"), L("low", "Low", "steel")] },
      },
      { key: "reported", title: "Reported", type: "date" },
      { key: "files", title: "Screenshots", type: "file" },
    ],
    groups: [
      { title: "Open", color: "oxblood" },
      { title: "Fixed", color: "sage" },
    ],
    items: [
      { group: 0, name: "Login button does nothing on Safari", data: { status: "progress", severity: "high", reported: "-2", assignee: ["$me"] } },
      { group: 0, name: "Typo on the pricing page", data: { status: "new", severity: "low", reported: "-1" } },
      { group: 1, name: "Export fails for large boards", data: { status: "fixed", severity: "critical", reported: "-9" } },
    ],
    views: { kanban: { column: "status" } },
    automations: [{ trigger: { type: "value_changed", column: "status", to: "fixed" }, action: { type: "move_group", group: 1 } }],
  },
  {
    id: "sales",
    name: "Sales pipeline",
    description: "Track deals from first contact to won, with values you can add up.",
    item_label: "Deal",
    columns: [
      { key: "owner", title: "Owner", type: "person", width: 110 },
      {
        key: "stage",
        title: "Stage",
        type: "status",
        settings: {
          labels: [L("lead", "Lead", "sand"), L("qualified", "Qualified", "slate"), L("proposal", "Proposal", "plum"), L("negotiation", "Negotiation", "ochre"), L("won", "Won", "sage"), L("lost", "Lost", "oxblood")],
        },
      },
      { key: "value", title: "Value", type: "number", width: 120, settings: { unit: "£" } },
      { key: "email", title: "Contact email", type: "email" },
      { key: "close", title: "Expected close", type: "date" },
    ],
    groups: [
      { title: "Active deals", color: "ochre" },
      { title: "Closed", color: "slate" },
    ],
    items: [
      { group: 0, name: "Northwind renewal", data: { owner: ["$me"], stage: "negotiation", value: 18000, close: "+12" } },
      { group: 0, name: "Harbour & Co pilot", data: { stage: "proposal", value: 6500, close: "+25" } },
      { group: 0, name: "Fenwick Studio", data: { stage: "lead", value: 2400 } },
      { group: 1, name: "Atlas Logistics", data: { stage: "won", value: 12000, close: "-5" } },
    ],
    views: { kanban: { column: "stage" }, calendar: { column: "close" } },
  },
  {
    id: "hiring",
    name: "Hiring",
    description: "Candidates by stage, with CVs and interview dates in one place.",
    item_label: "Candidate",
    columns: [
      { key: "recruiter", title: "Recruiter", type: "person", width: 110 },
      {
        key: "stage",
        title: "Stage",
        type: "status",
        settings: {
          labels: [L("applied", "Applied", "sand"), L("screen", "Screening", "slate"), L("interview", "Interview", "plum"), L("offer", "Offer", "ochre"), L("hired", "Hired", "sage"), L("declined", "Not a fit", "oxblood")],
        },
      },
      { key: "role", title: "Role", type: "text" },
      { key: "email", title: "Email", type: "email" },
      { key: "interview", title: "Interview", type: "date" },
      { key: "cv", title: "CV", type: "file" },
    ],
    groups: [
      { title: "In process", color: "plum" },
      { title: "Decided", color: "slate" },
    ],
    items: [
      { group: 0, name: "Sam Patel", data: { stage: "interview", role: "Product designer", interview: "+2", recruiter: ["$me"] } },
      { group: 0, name: "Alex Moreno", data: { stage: "screen", role: "Engineer" } },
    ],
    views: { kanban: { column: "stage" }, calendar: { column: "interview" } },
  },
  {
    id: "requests",
    name: "Team requests",
    description: "Collect requests with a public form; new ones are assigned to you.",
    item_label: "Request",
    columns: [
      { key: "owner", title: "Owner", type: "person", width: 110 },
      {
        key: "status",
        title: "Status",
        type: "status",
        settings: { labels: [L("new", "New", "slate"), L("working", "In progress", "ochre"), L("done", "Done", "sage")] },
      },
      { key: "email", title: "Requester email", type: "email" },
      { key: "details", title: "Details", type: "text", width: 240 },
      { key: "needed", title: "Needed by", type: "date" },
    ],
    groups: [
      { title: "Inbox", color: "slate" },
      { title: "Done", color: "sage" },
    ],
    items: [{ group: 0, name: "New laptop for onboarding", data: { status: "new", details: "Starts on Monday", needed: "+4" } }],
    views: { kanban: { column: "status" }, calendar: { column: "needed" } },
    automations: [
      { trigger: { type: "item_created" }, action: { type: "assign", column: "owner", person: "$me" } },
      { trigger: { type: "value_changed", column: "status", to: "done" }, action: { type: "move_group", group: 1 } },
    ],
  },
];
