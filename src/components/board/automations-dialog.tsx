"use client";

import { Plus, Trash2, X, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import { formatDate } from "@/lib/dates";
import { timeAgo } from "@/lib/time";
import type { Automation, AutomationAction, AutomationTrigger, Column, ColumnType, ItemData, Member } from "@/lib/types";
import { COMPUTED_TYPES } from "@/lib/types";
import { useToast } from "../ui/toast";
import type { BoardApi } from "./use-board";
import { useConfirm } from "../ui/confirm";
import { HelpLink } from "@/components/help/help-link";

const MAX_AUTOMATIONS = 25;

/** Columns whose value an automation can set. */
const SETTABLE: ColumnType[] = ["status", "checkbox", "date", "number", "text", "email", "link"];

type Value = ItemData[string] | "$today";

// ---------------- Sentences ----------------

function valueLabel(column: Column | undefined, value: Value | undefined): string {
  if (value === undefined || value === null || value === "") return "empty";
  if (value === "$today") return "today";
  if (!column) return String(value);
  switch (column.type) {
    case "status":
      return column.settings.labels?.find((l) => l.id === value)?.text || "a deleted label";
    case "checkbox":
      return value === true ? "checked" : "unchecked";
    case "date":
      return typeof value === "string" ? formatDate(value) : String(value);
    default:
      return String(value);
  }
}

function colTitle(api: BoardApi, id: string | undefined) {
  return api.columns.find((c) => c.id === id)?.title ?? "a deleted column";
}

export function describeTrigger(api: BoardApi, t: AutomationTrigger) {
  const label = api.board.item_label.toLowerCase();
  switch (t.type) {
    case "item_created":
      return `When a new ${label} is created`;
    case "value_changed": {
      const col = api.columns.find((c) => c.id === t.column);
      return t.to === undefined
        ? `When ${colTitle(api, t.column)} changes`
        : `When ${colTitle(api, t.column)} changes to ${valueLabel(col, t.to)}`;
    }
    case "date_arrives":
      return `When the ${colTitle(api, t.column)} date arrives`;
  }
}

export function describeAction(api: BoardApi, a: AutomationAction, members: Member[]) {
  const name = (id: string) => {
    const m = members.find((x) => x.id === id);
    return m?.full_name || m?.email || "a former member";
  };
  switch (a.type) {
    case "set_value": {
      const col = api.columns.find((c) => c.id === a.column);
      return a.value === null || a.value === undefined
        ? `clear ${colTitle(api, a.column)}`
        : `set ${colTitle(api, a.column)} to ${valueLabel(col, a.value)}`;
    }
    case "move_group":
      return `move it to ${api.groups.find((g) => g.id === a.group)?.title ?? "a deleted group"}`;
    case "assign":
      return `assign ${name(a.person)} in ${colTitle(api, a.column)}`;
    case "notify": {
      const who = [...a.people.map(name), ...(a.column ? [`the people in ${colTitle(api, a.column)}`] : [])];
      const list = who.length > 1 ? `${who.slice(0, -1).join(", ")} and ${who.at(-1)}` : (who[0] ?? "nobody");
      return `notify ${list}`;
    }
  }
}

// ---------------- Dialog ----------------

export function AutomationsDialog({ api, members, onClose }: { api: BoardApi; members: Member[]; onClose: () => void }) {
  const ask = useConfirm();
  const [list, setList] = useState<Automation[] | null>(null);
  const [composing, setComposing] = useState(false);
  const toast = useToast();
  const boardId = api.board.id;

  useEffect(() => {
    let cancelled = false;
    void createClient()
      .from("automations")
      .select("*")
      .eq("board_id", boardId)
      .order("created_at")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) toast(`Couldn't load automations: ${error.message}`);
        setList((data as Automation[] | null) ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [boardId, toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !composing && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, composing]);

  async function add(trigger: AutomationTrigger, action: AutomationAction) {
    const { data, error } = await createClient()
      .from("automations")
      .insert({ board_id: boardId, trigger: trigger as Json as NonNullable<Json>, action: action as Json as NonNullable<Json> })
      .select("*")
      .single();
    if (error) return toast(`Couldn't save: ${error.message}`);
    setList((l) => [...(l ?? []), data as Automation]);
    setComposing(false);
  }

  async function toggle(a: Automation) {
    setList((l) => l?.map((x) => (x.id === a.id ? { ...x, enabled: !a.enabled } : x)) ?? l);
    const { error } = await createClient().from("automations").update({ enabled: !a.enabled }).eq("id", a.id);
    if (error) {
      setList((l) => l?.map((x) => (x.id === a.id ? a : x)) ?? l);
      toast(`Couldn't save: ${error.message}`);
    }
  }

  async function remove(a: Automation) {
    if (!(await ask({ title: "Delete this automation?", message: "It stops running straight away." }))) return;
    setList((l) => l?.filter((x) => x.id !== a.id) ?? l);
    const { error } = await createClient().from("automations").delete().eq("id", a.id);
    if (error) {
      setList((l) => [...(l ?? []), a]);
      toast(`Couldn't delete: ${error.message}`);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 px-4 py-3 sm:py-[8vh]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="automations-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-line bg-paper shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 id="automations-title" className="font-serif text-2xl">
              Automations
            </h2>
            <p className="mt-0.5 text-sm text-grey">
              Let {api.board.name} do the routine work: when something happens, Flow does the rest.{" "}
              <HelpLink article="automations" />
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-grey hover:bg-wash">
            <X size={20} />
          </button>
        </header>

        <div className="px-6 py-5">
          {list === null && <p className="text-sm text-grey">Loading…</p>}
          {list?.length === 0 && !composing && (
            <div className="rounded-lg border border-dashed border-line px-6 py-8 text-center">
              <Zap size={22} className="mx-auto text-ochre" />
              <p className="mt-2 font-serif text-lg">No automations yet</p>
              <p className="mt-1 text-sm text-grey">For example: when Status changes to Done, move the item to a Done group.</p>
            </div>
          )}
          {list && list.length > 0 && (
            <ul className="space-y-2">
              {list.map((a) => (
                <li key={a.id} className={`rounded-lg border border-line px-4 py-3 ${a.enabled ? "" : "bg-wash/60"}`}>
                  <div className="flex items-start gap-3">
                    <Zap size={16} className={`mt-0.5 shrink-0 ${a.enabled ? "text-ochre" : "text-soft"}`} />
                    <p className={`min-w-0 flex-1 text-sm leading-relaxed ${a.enabled ? "" : "text-grey"}`}>
                      <span className="font-medium">{describeTrigger(api, a.trigger)}</span>, {describeAction(api, a.action, members)}.
                    </p>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={a.enabled}
                      aria-label={a.enabled ? "Turn off" : "Turn on"}
                      onClick={() => void toggle(a)}
                      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${a.enabled ? "bg-[var(--label-sage)]" : "bg-line"}`}
                    >
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-paper shadow transition-[left] ${a.enabled ? "left-[18px]" : "left-0.5"}`} />
                    </button>
                    <button type="button" aria-label="Delete automation" onClick={() => void remove(a)} className="rounded p-0.5 text-grey hover:text-oxblood">
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <p className="ml-7 mt-1 text-xs text-grey">
                    {a.run_count > 0
                      ? `Ran ${a.run_count} ${a.run_count === 1 ? "time" : "times"}${a.last_run_at ? `, last ${timeAgo(a.last_run_at)}` : ""}`
                      : "Hasn't run yet"}
                  </p>
                  {a.last_error && <p className="ml-7 mt-1 text-xs text-oxblood">Last attempt failed: {a.last_error}</p>}
                </li>
              ))}
            </ul>
          )}

          {composing ? (
            <AutomationEditor api={api} members={members} onSave={(t, a) => void add(t, a)} onCancel={() => setComposing(false)} />
          ) : (
            list !== null &&
            (list.length < MAX_AUTOMATIONS ? (
              <button
                type="button"
                onClick={() => setComposing(true)}
                className="mt-4 flex items-center gap-1.5 rounded-md bg-black px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90"
              >
                <Plus size={15} /> New automation
              </button>
            ) : (
              <p className="mt-4 text-sm text-grey">A board can have up to {MAX_AUTOMATIONS} automations.</p>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------- Editor ----------------

const selectClass = "rounded-md border border-line bg-paper px-2 py-1 text-sm";

function AutomationEditor({
  api,
  members,
  onSave,
  onCancel,
}: {
  api: BoardApi;
  members: Member[];
  onSave: (t: AutomationTrigger, a: AutomationAction) => void;
  onCancel: () => void;
}) {
  // Formulas and mirrors are worked out on screen, never saved, so nothing can trigger on them.
  const cols = api.columns.filter((c) => !COMPUTED_TYPES.includes(c.type));
  const dateCols = cols.filter((c) => c.type === "date" || c.type === "timeline");
  const personCols = cols.filter((c) => c.type === "person");
  const settable = cols.filter((c) => SETTABLE.includes(c.type));
  const firstStatus = cols.find((c) => c.type === "status");

  const [tType, setTType] = useState<AutomationTrigger["type"]>(firstStatus ? "value_changed" : "item_created");
  const [tColumn, setTColumn] = useState(firstStatus?.id ?? cols[0]?.id ?? "");
  const [tTo, setTTo] = useState<Value | undefined>(firstStatus?.settings.labels?.at(-1)?.id);

  const [aType, setAType] = useState<AutomationAction["type"]>("move_group");
  const [aColumn, setAColumn] = useState(settable[0]?.id ?? "");
  const [aValue, setAValue] = useState<Value>(null);
  const [aGroup, setAGroup] = useState(api.groups.at(-1)?.id ?? "");
  const [aPerson, setAPerson] = useState(members[0]?.id ?? "");
  const [aPersonCol, setAPersonCol] = useState(personCols[0]?.id ?? "");
  const [aPeople, setAPeople] = useState<string[]>([]);
  const [aPeopleCol, setAPeopleCol] = useState<string>("");
  const [message, setMessage] = useState("");

  const tCol = cols.find((c) => c.id === tColumn);
  const aCol = cols.find((c) => c.id === aColumn);

  function build(): [AutomationTrigger, AutomationAction] | string {
    let trigger: AutomationTrigger;
    if (tType === "item_created") trigger = { type: "item_created" };
    else if (tType === "date_arrives") {
      if (!dateCols.some((c) => c.id === tColumn)) return "Pick a date column.";
      trigger = { type: "date_arrives", column: tColumn };
    } else {
      if (!tCol) return "Pick a column.";
      trigger = tTo === undefined ? { type: "value_changed", column: tColumn } : { type: "value_changed", column: tColumn, to: tTo as ItemData[string] };
    }

    let action: AutomationAction;
    if (aType === "set_value") {
      if (!aCol || !SETTABLE.includes(aCol.type)) return "Pick a column to set.";
      action = { type: "set_value", column: aColumn, value: aValue === "" ? null : aValue };
    } else if (aType === "move_group") {
      if (!api.groups.some((g) => g.id === aGroup)) return "Pick a group.";
      action = { type: "move_group", group: aGroup };
    } else if (aType === "assign") {
      if (!personCols.some((c) => c.id === aPersonCol)) return "This board needs a People column first.";
      if (!aPerson) return "Pick someone to assign.";
      action = { type: "assign", column: aPersonCol, person: aPerson };
    } else {
      if (!aPeople.length && !aPeopleCol) return "Pick who to notify.";
      if (!message.trim()) return "Write the notification message.";
      action = { type: "notify", people: aPeople, ...(aPeopleCol ? { column: aPeopleCol } : {}), message: message.trim().slice(0, 300) };
    }
    return [trigger, action];
  }

  const result = build();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="mt-4 rounded-lg border border-ink p-4">
      <p className="mb-3 text-xs font-medium uppercase tracking-wide text-grey">New automation</p>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">When</span>
        <select
          aria-label="Trigger"
          value={tType}
          onChange={(e) => {
            const t = e.target.value as AutomationTrigger["type"];
            setTType(t);
            if (t === "date_arrives") setTColumn(dateCols[0]?.id ?? "");
            if (t === "value_changed") {
              setTColumn(cols[0]?.id ?? "");
              setTTo(undefined);
            }
          }}
          className={selectClass}
        >
          <option value="item_created">a new {api.board.item_label.toLowerCase()} is created</option>
          <option value="value_changed" disabled={!cols.length}>
            a column changes
          </option>
          <option value="date_arrives" disabled={!dateCols.length}>
            a date arrives
          </option>
        </select>

        {tType === "value_changed" && (
          <>
            <select
              aria-label="Column that changes"
              value={tColumn}
              onChange={(e) => {
                setTColumn(e.target.value);
                setTTo(undefined);
              }}
              className={selectClass}
            >
              {cols.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            {tCol && (tCol.type === "status" || tCol.type === "checkbox") && (
              <>
                <span>changes to</span>
                <select
                  aria-label="Changes to"
                  value={tTo === undefined ? "__any" : JSON.stringify(tTo)}
                  onChange={(e) => setTTo(e.target.value === "__any" ? undefined : (JSON.parse(e.target.value) as Value))}
                  className={selectClass}
                >
                  <option value="__any">anything</option>
                  {tCol.type === "status" &&
                    (tCol.settings.labels ?? []).map((l) => (
                      <option key={l.id} value={JSON.stringify(l.id)}>
                        {l.text || "(blank label)"}
                      </option>
                    ))}
                  {tCol.type === "checkbox" && <option value="true">checked</option>}
                </select>
              </>
            )}
          </>
        )}

        {tType === "date_arrives" && (
          <select aria-label="Date column" value={tColumn} onChange={(e) => setTColumn(e.target.value)} className={selectClass}>
            {dateCols.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">then</span>
        <select
          aria-label="Action"
          value={aType}
          onChange={(e) => {
            setAType(e.target.value as AutomationAction["type"]);
            setAValue(null);
          }}
          className={selectClass}
        >
          <option value="move_group">move it to a group</option>
          <option value="set_value" disabled={!settable.length}>
            set a column
          </option>
          <option value="assign" disabled={!personCols.length}>
            assign someone
          </option>
          <option value="notify">notify people</option>
        </select>

        {aType === "move_group" && (
          <select aria-label="Group" value={aGroup} onChange={(e) => setAGroup(e.target.value)} className={selectClass}>
            {api.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
        )}

        {aType === "set_value" && (
          <>
            <select
              aria-label="Column to set"
              value={aColumn}
              onChange={(e) => {
                setAColumn(e.target.value);
                setAValue(null);
              }}
              className={selectClass}
            >
              {settable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
            <span>to</span>
            {aCol && <ValueInput column={aCol} value={aValue} onChange={setAValue} />}
          </>
        )}

        {aType === "assign" && (
          <>
            <select aria-label="Person" value={aPerson} onChange={(e) => setAPerson(e.target.value)} className={selectClass}>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name || m.email}
                </option>
              ))}
            </select>
            <span>in</span>
            <select aria-label="People column" value={aPersonCol} onChange={(e) => setAPersonCol(e.target.value)} className={selectClass}>
              {personCols.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      {aType === "notify" && (
        <div className="mt-3 space-y-3 text-sm">
          <fieldset>
            <legend className="mb-1.5 text-grey">Who should hear about it?</legend>
            <div className="flex flex-wrap gap-1.5">
              {members.map((m) => {
                const on = aPeople.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setAPeople(on ? aPeople.filter((x) => x !== m.id) : [...aPeople, m.id])}
                    className={`rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-ink bg-ink text-paper" : "border-line hover:bg-wash"}`}
                  >
                    {m.full_name || m.email}
                  </button>
                );
              })}
            </div>
            {personCols.length > 0 && (
              <label className="mt-2 flex items-center gap-2">
                <span className="text-grey">and the people in</span>
                <select aria-label="Also notify the people in" value={aPeopleCol} onChange={(e) => setAPeopleCol(e.target.value)} className={selectClass}>
                  <option value="">no column</option>
                  {personCols.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </fieldset>
          <label className="block">
            <span className="mb-1 block text-grey">Message</span>
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={300}
              placeholder="e.g. A new request needs a look"
              className="w-full rounded-md border border-line bg-paper px-2 py-1.5 outline-none focus:border-ink"
            />
          </label>
        </div>
      )}

      {typeof result !== "string" && (
        <p className="mt-4 rounded-md bg-wash px-3 py-2 text-sm">
          <span className="font-medium">{describeTrigger(api, result[0])}</span>, {describeAction(api, result[1], members)}.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-oxblood">
          {error}
        </p>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={() => {
            if (typeof result === "string") return setError(result);
            onSave(...result);
          }}
          className="rounded-md bg-black px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90"
        >
          Create automation
        </button>
        <button type="button" onClick={onCancel} className="rounded-md px-3 py-1.5 text-sm hover:bg-wash">
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Picks the value a "set a column" action writes. */
function ValueInput({ column, value, onChange }: { column: Column; value: Value; onChange: (v: Value) => void }) {
  switch (column.type) {
    case "status":
      return (
        <select
          aria-label="Value"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value || null)}
          className={selectClass}
        >
          <option value="">empty</option>
          {(column.settings.labels ?? []).map((l) => (
            <option key={l.id} value={l.id}>
              {l.text || "(blank label)"}
            </option>
          ))}
        </select>
      );
    case "checkbox":
      return (
        <select aria-label="Value" value={value === true ? "on" : ""} onChange={(e) => onChange(e.target.value === "on" ? true : null)} className={selectClass}>
          <option value="on">checked</option>
          <option value="">unchecked</option>
        </select>
      );
    case "date": {
      const mode = value === "$today" ? "today" : typeof value === "string" && value ? "date" : "";
      return (
        <>
          <select
            aria-label="Value"
            value={mode}
            onChange={(e) => onChange(e.target.value === "today" ? "$today" : e.target.value === "date" ? new Date().toISOString().slice(0, 10) : null)}
            className={selectClass}
          >
            <option value="">empty</option>
            <option value="today">the day it happens</option>
            <option value="date">a specific date</option>
          </select>
          {mode === "date" && (
            <input type="date" aria-label="Date" value={value as string} onChange={(e) => onChange(e.target.value || null)} className={selectClass} />
          )}
        </>
      );
    }
    case "number":
      return (
        <input
          type="number"
          step="any"
          aria-label="Value"
          value={typeof value === "number" ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          className={`${selectClass} w-28`}
        />
      );
    default:
      return (
        <input
          aria-label="Value"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          maxLength={500}
          placeholder="empty"
          className={`${selectClass} w-48`}
        />
      );
  }
}
