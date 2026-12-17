"use client";

import { AlarmClock, Repeat, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { addDays, formatDate, fromIso, isIsoDate, todayIso } from "@/lib/dates";
import { createClient } from "@/lib/supabase/client";
import type { Item, Recurrence, Reminder, RepeatFreq } from "@/lib/types";
import { useToast } from "../ui/toast";
import { asTimeline } from "./cells";
import type { BoardApi } from "./use-board";
import { HelpLink } from "@/components/help/help-link";

const WHEN = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** "YYYY-MM-DDTHH:mm" in local time, for datetime-local inputs. */
function localInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function at9(iso: string) {
  const d = fromIso(iso);
  d.setHours(9, 0, 0, 0);
  return d;
}

/** The item's first date: a Date column's value or a Timeline's start. */
function dueDate(api: BoardApi, item: Item) {
  for (const c of api.columns) {
    const v = item.data[c.id];
    if (c.type === "date" && isIsoDate(v)) return v;
    if (c.type === "timeline") {
      const t = asTimeline(v);
      if (t) return t.from;
    }
  }
  return null;
}

/** Reminders (just for you) and repeating, for one item. */
export function ItemSchedule({ api, item }: { api: BoardApi; item: Item }) {
  return (
    <div className="space-y-8">
      <Reminders api={api} item={item} />
      <RepeatSection api={api} item={item} />
    </div>
  );
}

function Reminders({ api, item }: { api: BoardApi; item: Item }) {
  const toast = useToast();
  const [list, setList] = useState<Reminder[] | null>(null);
  const [custom, setCustom] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const due = dueDate(api, item);

  useEffect(() => {
    let live = true;
    void createClient()
      .from("item_reminders")
      .select("*")
      .eq("item_id", item.id)
      .order("remind_at")
      .then(({ data }) => live && setList(data ?? []));
    return () => {
      live = false;
    };
  }, [item.id]);

  async function add(when: Date) {
    if (when.getTime() <= Date.now()) {
      toast("Pick a time in the future.");
      return;
    }
    setSaving(true);
    const { data, error } = await createClient()
      .from("item_reminders")
      .insert({ item_id: item.id, remind_at: when.toISOString(), note: note.trim() })
      .select("*")
      .single();
    setSaving(false);
    if (error) {
      toast(`Couldn't set the reminder: ${error.message}`);
      return;
    }
    setList((l) => [...(l ?? []), data].sort((a, b) => a.remind_at.localeCompare(b.remind_at)));
    setNote("");
    setCustom("");
  }

  async function remove(r: Reminder) {
    setList((l) => l?.filter((x) => x.id !== r.id) ?? l);
    const { error } = await createClient().from("item_reminders").delete().eq("id", r.id);
    if (error) {
      setList((l) => [...(l ?? []), r]);
      toast(`Couldn't remove it: ${error.message}`);
    }
  }

  function preset(kind: "hour" | "tomorrow" | "monday" | "before-due") {
    const now = new Date();
    const today = todayIso();
    if (kind === "hour") return add(new Date(now.getTime() + 3_600_000));
    if (kind === "tomorrow") return add(at9(addDays(today, 1)));
    if (kind === "monday") {
      const offset = ((8 - now.getDay()) % 7) || 7;
      return add(at9(addDays(today, offset)));
    }
    if (due) return add(at9(addDays(due, -1)));
  }

  const pending = list?.filter((r) => !r.sent_at) ?? [];
  const sent = list?.filter((r) => r.sent_at) ?? [];

  return (
    <section aria-labelledby="reminders-title">
      <h3 id="reminders-title" className="flex items-center gap-2 font-medium">
        <AlarmClock size={16} /> Remind me
      </h3>
      <p className="mt-0.5 text-sm text-grey">Only you get these, in your notifications.</p>

      <div className="mt-3 flex flex-wrap gap-2">
        <PresetButton onClick={() => void preset("hour")} disabled={saving}>In 1 hour</PresetButton>
        <PresetButton onClick={() => void preset("tomorrow")} disabled={saving}>Tomorrow 9:00</PresetButton>
        <PresetButton onClick={() => void preset("monday")} disabled={saving}>Next Monday 9:00</PresetButton>
        {due && (
          <PresetButton onClick={() => void preset("before-due")} disabled={saving}>
            Day before it&apos;s due
          </PresetButton>
        )}
      </div>

      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (custom) void add(new Date(custom));
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-grey">
          On
          <input
            type="datetime-local"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            min={localInput(new Date())}
            className="h-9 rounded-md border border-line bg-paper px-2 text-ink outline-none focus:border-ink"
          />
        </label>
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm text-grey">
          Note (optional)
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="Chase the invoice"
            className="h-9 rounded-md border border-line bg-paper px-2 text-ink outline-none focus:border-ink"
          />
        </label>
        <button
          type="submit"
          disabled={!custom || saving}
          className="h-9 rounded-md bg-black px-3 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-40"
        >
          Set reminder
        </button>
      </form>

      {list === null ? (
        <p className="mt-3 text-sm text-grey">Loading…</p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-md border border-line bg-paper empty:hidden" aria-label="Your reminders">
          {[...pending, ...sent].map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className={`min-w-0 flex-1 ${r.sent_at ? "text-grey" : ""}`}>
                <span className="font-medium">{WHEN.format(new Date(r.remind_at))}</span>
                {r.note && <span className="text-grey"> · {r.note}</span>}
                {r.sent_at && <span className="text-grey"> · sent</span>}
              </span>
              <button
                type="button"
                onClick={() => void remove(r)}
                aria-label={`Remove reminder for ${WHEN.format(new Date(r.remind_at))}`}
                className="rounded p-1 text-grey hover:bg-wash hover:text-ink"
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PresetButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="rounded-full border border-line bg-paper px-3 py-1 text-sm hover:border-ink disabled:opacity-40"
    >
      {children}
    </button>
  );
}

const FREQS: { id: RepeatFreq; label: string; unit: string }[] = [
  { id: "daily", label: "Daily", unit: "day" },
  { id: "weekdays", label: "Every weekday", unit: "" },
  { id: "weekly", label: "Weekly", unit: "week" },
  { id: "monthly", label: "Monthly", unit: "month" },
];

export function describeRepeat(r: Pick<Recurrence, "freq" | "every">) {
  const f = FREQS.find((x) => x.id === r.freq)!;
  if (r.freq === "weekdays" || r.every === 1) return f.label;
  return `Every ${r.every} ${f.unit}s`;
}

function RepeatSection({ api, item }: { api: BoardApi; item: Item }) {
  const toast = useToast();
  const [rule, setRule] = useState<Recurrence | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const dateColumns = api.columns.filter((c) => c.type === "date" || c.type === "timeline");

  useEffect(() => {
    let live = true;
    void createClient()
      .from("item_recurrences")
      .select("*")
      .eq("item_id", item.id)
      .maybeSingle()
      .then(({ data }) => live && setRule((data as Recurrence | null) ?? null));
    return () => {
      live = false;
    };
  }, [item.id]);

  async function save(next: { freq: RepeatFreq; every: number; date_column: string | null; next_on: string }) {
    const supabase = createClient();
    const res = rule
      ? await supabase.from("item_recurrences").update(next).eq("item_id", item.id).select("*").single()
      : await supabase.from("item_recurrences").insert({ item_id: item.id, ...next }).select("*").single();
    if (res.error) {
      toast(`Couldn't save: ${res.error.message}`);
      return;
    }
    setRule(res.data as Recurrence);
    setEditing(false);
  }

  async function stop() {
    const before = rule;
    setRule(null);
    const { error } = await createClient().from("item_recurrences").delete().eq("item_id", item.id);
    if (error) {
      setRule(before);
      toast(`Couldn't stop it: ${error.message}`);
    }
  }

  return (
    <section aria-labelledby="repeat-title">
      <h3 id="repeat-title" className="flex items-center gap-2 font-medium">
        <Repeat size={16} /> Repeat
      </h3>
      <p className="mt-0.5 text-sm text-grey">
        Add a fresh copy of this {api.board.item_label.toLowerCase()} on a schedule, with its statuses cleared.{" "}
        <HelpLink article="reminders-and-repeating" className="text-xs" />
      </p>

      {rule === undefined ? (
        <p className="mt-3 text-sm text-grey">Loading…</p>
      ) : editing ? null : rule ? (
        <div className="mt-3 rounded-md border border-line bg-paper px-3 py-2.5 text-sm">
          <p>
            <span className="font-medium">{describeRepeat(rule)}</span>
            <span className="text-grey"> · next copy {formatDate(rule.next_on)}</span>
          </p>
          {rule.date_column && (
            <p className="text-grey">
              Sets {api.columns.find((c) => c.id === rule.date_column)?.title ?? "the date"} on each copy
            </p>
          )}
          {rule.last_error && <p className="mt-1 text-oxblood">Last run failed: {rule.last_error}</p>}
          {!api.readOnly && (
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => setEditing(true)} className="rounded-md border border-line px-2.5 py-1 hover:border-ink">
                Change
              </button>
              <button type="button" onClick={() => void stop()} className="rounded-md px-2.5 py-1 text-oxblood hover:bg-wash">
                Stop repeating
              </button>
            </div>
          )}
        </div>
      ) : api.readOnly ? (
        <p className="mt-3 text-sm text-grey">This doesn&apos;t repeat.</p>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-3 rounded-md border border-line bg-paper px-3 py-1.5 text-sm hover:border-ink"
        >
          Make it repeat
        </button>
      )}

      {editing && rule !== undefined && (
        <RepeatForm
          initial={rule}
          dateColumns={dateColumns}
          onCancel={() => setEditing(false)}
          onSave={(v) => void save(v)}
        />
      )}
    </section>
  );
}

function RepeatForm({
  initial,
  dateColumns,
  onCancel,
  onSave,
}: {
  initial: Recurrence | null;
  dateColumns: { id: string; title: string }[];
  onCancel: () => void;
  onSave: (v: { freq: RepeatFreq; every: number; date_column: string | null; next_on: string }) => void;
}) {
  const [freq, setFreq] = useState<RepeatFreq>(initial?.freq ?? "weekly");
  const [every, setEvery] = useState(initial?.every ?? 1);
  const [start, setStart] = useState(() => initial?.next_on ?? addDays(todayIso(), 1));
  const [dateColumn, setDateColumn] = useState<string>(initial ? (initial.date_column ?? "") : (dateColumns[0]?.id ?? ""));
  const unit = FREQS.find((f) => f.id === freq)!.unit;
  const field = "h-9 rounded-md border border-line bg-paper px-2 text-sm text-ink outline-none focus:border-ink";

  return (
    <form
      className="mt-3 space-y-3 rounded-md border border-line bg-paper p-3"
      aria-label="Repeat settings"
      onSubmit={(e) => {
        e.preventDefault();
        if (!isIsoDate(start)) return;
        onSave({ freq, every: freq === "weekdays" ? 1 : every, date_column: dateColumn || null, next_on: start });
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-grey">
          Repeat
          <select value={freq} onChange={(e) => setFreq(e.target.value as RepeatFreq)} className={field}>
            {FREQS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        {freq !== "weekdays" && (
          <label className="flex flex-col gap-1 text-sm text-grey">
            Every
            <span className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={12}
                value={every}
                onChange={(e) => setEvery(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                className={`${field} w-16`}
              />
              <span className="text-ink">{every === 1 ? unit : `${unit}s`}</span>
            </span>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm text-grey">
          First copy on
          <input type="date" required value={start} min={todayIso()} onChange={(e) => setStart(e.target.value)} className={field} />
        </label>
      </div>
      {dateColumns.length > 0 && (
        <label className="flex flex-col gap-1 text-sm text-grey">
          Date on each copy
          <select value={dateColumn} onChange={(e) => setDateColumn(e.target.value)} className={field}>
            <option value="">Don&apos;t set a date</option>
            {dateColumns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex gap-2">
        <button type="submit" className="rounded-md bg-black px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90">
          Save
        </button>
        <button type="button" onClick={onCancel} className="rounded-md px-3 py-1.5 text-sm hover:bg-wash">
          Cancel
        </button>
      </div>
    </form>
  );
}
