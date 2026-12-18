"use client";

import { Columns2, MoreHorizontal, Pencil, Plus, RefreshCw, Square, Table2, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteDashboard, renameDashboard } from "@/app/(app)/actions";
import type { DashboardData } from "@/lib/data";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import { BY_GROUP, type Column, type Widget, type WidgetType } from "@/lib/types";
import { EditableText } from "../ui/editable-text";
import { MenuItem, Popover } from "../ui/popover";
import { useToast } from "../ui/toast";
import { Battery, BarList, breakdown, DeadlineList, SliceTable, StatTile } from "./widgets";
import { useConfirm } from "../ui/confirm";
import { useRefreshOnReturn } from "@/lib/use-refresh-on-return";
import { HelpLink } from "@/components/help/help-link";

const TYPES: { type: WidgetType; label: string; hint: string }[] = [
  { type: "number", label: "Number", hint: "Count items, or add up a Numbers column" },
  { type: "chart", label: "Breakdown", hint: "Items per status, person or group" },
  { type: "battery", label: "Progress", hint: "How much is done, as one bar" },
  { type: "deadlines", label: "Deadlines", hint: "Overdue and due in the next 7 days" },
];

/** Which columns each widget type can read. */
function candidates(type: WidgetType, agg: Widget["agg"], columns: Column[]): { id: string; title: string }[] {
  switch (type) {
    case "number":
      return agg && agg !== "count" ? columns.filter((c) => c.type === "number") : [];
    case "chart":
      return [...columns.filter((c) => c.type === "status" || c.type === "person"), { id: BY_GROUP, title: "Groups" }];
    case "battery":
      return columns.filter((c) => c.type === "status");
    case "deadlines":
      return columns.filter((c) => c.type === "date" || c.type === "timeline");
  }
}

export function DashboardView({ initial }: { initial: DashboardData }) {
  const ask = useConfirm();
  const [widgets, setWidgets] = useState<Widget[]>(initial.dashboard.widgets);
  useRefreshOnReturn();
  const [editing, setEditing] = useState<Widget | "new" | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const data = initial;
  const id = initial.dashboard.id;

  async function save(next: Widget[]) {
    const before = widgets;
    setWidgets(next);
    const { error } = await createClient()
      .from("dashboards")
      .update({ widgets: next as unknown as NonNullable<Json> })
      .eq("id", id);
    if (error) {
      setWidgets(before);
      toast(`Couldn't save the dashboard: ${error.message}`);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <DashboardHeader
        id={id}
        name={initial.dashboard.name}
        workspaceName={initial.workspace.name}
        refreshing={refreshing}
        onRefresh={() => startRefresh(() => router.refresh())}
        onAdd={() => setEditing("new")}
      />

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-4 md:px-8 pb-16 pt-6">
        {widgets.length === 0 ? (
          <div className="mx-auto max-w-md rounded-lg border border-dashed border-line px-6 py-12 text-center">
            <p className="font-serif text-xl">An empty dashboard</p>
            <p className="mt-1 text-sm text-grey">
              Add widgets to see progress, workload and deadlines across your boards. <HelpLink article="dashboards" />
            </p>
            <button
              type="button"
              onClick={() => setEditing("new")}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-black px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90"
            >
              <Plus size={15} /> Add widget
            </button>
          </div>
        ) : (
          <div className={`grid grid-cols-1 gap-4 lg:grid-cols-2 ${refreshing ? "opacity-60" : ""}`}>
            {widgets.map((w) => (
              <WidgetCard
                key={w.id}
                widget={w}
                data={data}
                onEdit={() => setEditing(w)}
                onResize={() => void save(widgets.map((x) => (x.id === w.id ? { ...x, width: x.width === 2 ? 1 : 2 } : x)))}
                onRemove={async () => {
                  if (await ask({ title: `Remove "${w.title}"?`, message: "Only the widget is removed; your boards aren't affected.", confirmLabel: "Remove" })) void save(widgets.filter((x) => x.id !== w.id));
                }}
              />
            ))}
          </div>
        )}
      </div>

      {editing && (
        <WidgetEditor
          data={data}
          widget={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(w) => {
            setEditing(null);
            void save(editing === "new" ? [...widgets, w] : widgets.map((x) => (x.id === w.id ? w : x)));
          }}
        />
      )}
    </div>
  );
}

function DashboardHeader({
  id,
  name,
  workspaceName,
  refreshing,
  onRefresh,
  onAdd,
}: {
  id: string;
  name: string;
  workspaceName: string;
  refreshing: boolean;
  onRefresh: () => void;
  onAdd: () => void;
}) {
  const ask = useConfirm();
  const [menu, setMenu] = useState(false);
  const [, startTransition] = useTransition();
  const anchor = useRef<HTMLButtonElement>(null);
  const toast = useToast();

  useEffect(() => {
    document.title = `${name} · Flow`;
  }, [name]);

  return (
    <header className="border-b border-line bg-paper px-4 md:px-8 pb-4 pt-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-grey">{workspaceName} · Dashboard</p>
          <div className="-ml-1.5 mt-0.5 flex items-center gap-2">
            <EditableText
              value={name}
              maxLength={120}
              onSave={(n) =>
                startTransition(async () => {
                  const res = await renameDashboard(id, n);
                  if (res?.error) toast(res.error);
                })
              }
              className="font-serif text-[30px] leading-tight"
              inputClassName="font-serif text-[30px] leading-tight w-[28rem]"
            />
            <button
              ref={anchor}
              type="button"
              onClick={() => setMenu((m) => !m)}
              aria-label="Dashboard options"
              className="rounded-md p-1 text-grey hover:bg-wash"
            >
              <MoreHorizontal size={18} />
            </button>
            <Popover anchorRef={anchor} open={menu} onClose={() => setMenu(false)} className="w-52 p-1.5">
              <MenuItem
                danger
                icon={<Trash2 size={14} />}
                onClick={async () => {
                  setMenu(false);
                  if (!(await ask({ title: `Delete the "${name}" dashboard?`, message: "Your boards aren't affected.", confirmLabel: "Delete dashboard" }))) return;
                  startTransition(async () => {
                    const res = await deleteDashboard(id);
                    if (res?.error) toast(res.error);
                  });
                }}
              >
                Delete dashboard
              </MenuItem>
            </Popover>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="mt-6 flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm hover:bg-wash"
        >
          <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} /> Refresh
        </button>
        <button
          type="button"
          onClick={onAdd}
          className="mt-6 flex items-center gap-1.5 rounded-md bg-black px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90"
        >
          <Plus size={15} /> Add widget
        </button>
      </div>
    </header>
  );
}

function WidgetCard({
  widget,
  data,
  onEdit,
  onResize,
  onRemove,
}: {
  widget: Widget;
  data: DashboardData;
  onEdit: () => void;
  onResize: () => void;
  onRemove: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [table, setTable] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const boards = data.boards.filter((b) => widget.boards.includes(b.board.id));
  const slices = widget.type === "chart" || widget.type === "battery" ? breakdown(widget, data) : [];
  const byLabel = slices.some((s) => s.key.startsWith("p:"))
    ? "Person"
    : slices.some((s) => s.key.startsWith("g:"))
      ? "Group"
      : "Status";

  return (
    <section
      aria-label={widget.title}
      className={`flex min-h-48 flex-col rounded-lg border border-line bg-paper p-5 ${widget.width === 2 ? "lg:col-span-2" : ""}`}
    >
      <div className="mb-4 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-medium">{widget.title}</h2>
          <p className="truncate text-xs text-grey">
            {boards.length === 0
              ? "No boards picked"
              : boards.length === 1
                ? boards[0].board.name
                : `${boards.length} boards`}
          </p>
        </div>
        {slices.length > 0 && (
          <button
            type="button"
            onClick={() => setTable((t) => !t)}
            aria-pressed={table}
            aria-label={table ? "Show chart" : "Show as table"}
            title={table ? "Show chart" : "Show as table"}
            className="rounded-md p-1 text-grey hover:bg-wash hover:text-ink"
          >
            <Table2 size={16} />
          </button>
        )}
        <button
          ref={anchor}
          type="button"
          onClick={() => setMenu((m) => !m)}
          aria-label={`${widget.title} options`}
          className="rounded-md p-1 text-grey hover:bg-wash hover:text-ink"
        >
          <MoreHorizontal size={16} />
        </button>
        <Popover anchorRef={anchor} open={menu} onClose={() => setMenu(false)} align="end" className="w-48 p-1.5">
          <MenuItem
            icon={<Pencil size={14} />}
            onClick={() => {
              setMenu(false);
              onEdit();
            }}
          >
            Edit widget
          </MenuItem>
          <MenuItem
            icon={widget.width === 2 ? <Square size={14} /> : <Columns2 size={14} />}
            onClick={() => {
              setMenu(false);
              onResize();
            }}
          >
            {widget.width === 2 ? "Half width" : "Full width"}
          </MenuItem>
          <MenuItem
            danger
            icon={<Trash2 size={14} />}
            onClick={() => {
              setMenu(false);
              onRemove();
            }}
          >
            Remove
          </MenuItem>
        </Popover>
      </div>

      <div className="min-h-0 flex-1">
        {widget.type === "number" && <StatTile widget={widget} data={data} />}
        {widget.type === "deadlines" && <DeadlineList widget={widget} data={data} />}
        {(widget.type === "chart" || widget.type === "battery") &&
          (table ? (
            <SliceTable slices={slices} label={byLabel} />
          ) : widget.type === "chart" ? (
            <BarList slices={slices} empty="No items to break down yet." />
          ) : (
            <Battery slices={slices} />
          ))}
      </div>
    </section>
  );
}

// ---------------- Editor ----------------

function WidgetEditor({
  data,
  widget,
  onClose,
  onSave,
}: {
  data: DashboardData;
  widget: Widget | null;
  onClose: () => void;
  onSave: (w: Widget) => void;
}) {
  const [type, setType] = useState<WidgetType>(widget?.type ?? "chart");
  const [title, setTitle] = useState(widget?.title ?? "");
  const [boards, setBoards] = useState<string[]>(widget?.boards ?? data.boards.map((b) => b.board.id));
  const [agg, setAgg] = useState<Widget["agg"]>(widget?.agg ?? "count");
  const [columns, setColumns] = useState<Record<string, string>>(widget?.columns ?? {});

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  /** The chosen column on a board, or the first that fits. */
  const columnFor = (boardId: string) => {
    const options = candidates(type, agg, data.boards.find((b) => b.board.id === boardId)?.columns ?? []);
    return options.find((o) => o.id === columns[boardId])?.id ?? options[0]?.id;
  };
  const needsColumn = type !== "number" || (agg !== undefined && agg !== "count");
  const usable = boards.filter((b) => !needsColumn || columnFor(b));
  const defaultTitle = TYPES.find((t) => t.type === type)!.label;

  function submit() {
    const chosen: Record<string, string> = {};
    for (const b of boards) {
      const c = columnFor(b);
      if (c) chosen[b] = c;
    }
    onSave({
      id: widget?.id ?? crypto.randomUUID(),
      type,
      title: title.trim() || defaultTitle,
      boards,
      columns: chosen,
      ...(type === "number" ? { agg } : {}),
      width: widget?.width ?? (type === "deadlines" ? 2 : 1),
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 px-4 py-3 sm:py-[8vh]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="widget-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-xl border border-line bg-paper shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <header className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 id="widget-title" className="font-serif text-2xl">
            {widget ? "Edit widget" : "Add a widget"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-grey hover:bg-wash">
            <X size={20} />
          </button>
        </header>

        <div className="space-y-5 px-6 py-5">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Type</legend>
            <div className="grid grid-cols-2 gap-2">
              {TYPES.map((t) => (
                <button
                  key={t.type}
                  type="button"
                  aria-pressed={type === t.type}
                  onClick={() => setType(t.type)}
                  className={`rounded-md border px-3 py-2 text-left ${type === t.type ? "border-ink bg-wash" : "border-line hover:bg-wash"}`}
                >
                  <span className="block text-sm font-medium">{t.label}</span>
                  <span className="block text-xs text-grey">{t.hint}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block text-sm">
            <span className="mb-1 block font-medium">Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              placeholder={defaultTitle}
              className="w-full rounded-md border border-line bg-paper px-2 py-1.5 outline-none focus:border-ink"
            />
          </label>

          {type === "number" && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Show</span>
              <select
                value={agg}
                onChange={(e) => setAgg(e.target.value as Widget["agg"])}
                className="rounded-md border border-line bg-paper px-2 py-1.5"
              >
                <option value="count">How many items there are</option>
                <option value="sum">The total of a Numbers column</option>
                <option value="avg">The average of a Numbers column</option>
              </select>
            </label>
          )}

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Boards</legend>
            {data.boards.length === 0 && <p className="text-sm text-grey">This workspace has no boards yet.</p>}
            <ul className="space-y-1.5">
              {data.boards.map((b) => {
                const on = boards.includes(b.board.id);
                const options = candidates(type, agg, b.columns);
                return (
                  <li key={b.board.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <label className="flex min-w-0 flex-1 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) =>
                          setBoards(e.target.checked ? [...boards, b.board.id] : boards.filter((x) => x !== b.board.id))
                        }
                      />
                      <span className="truncate">{b.board.name}</span>
                    </label>
                    {on && needsColumn && options.length > 0 && (
                      <select
                        aria-label={`Column on ${b.board.name}`}
                        value={columnFor(b.board.id)}
                        onChange={(e) => setColumns({ ...columns, [b.board.id]: e.target.value })}
                        className="rounded-md border border-line bg-paper px-2 py-1 text-sm"
                      >
                        {options.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.title}
                          </option>
                        ))}
                      </select>
                    )}
                    {on && needsColumn && options.length === 0 && (
                      <span className="text-xs text-grey">No suitable column; skipped</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={submit}
              disabled={usable.length === 0}
              className="rounded-md bg-black px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50"
            >
              {widget ? "Save widget" : "Add widget"}
            </button>
            <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm hover:bg-wash">
              Cancel
            </button>
            {usable.length === 0 && <span className="text-xs text-grey">Pick at least one board with a suitable column.</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
