"use client";

import { Check, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Hash, Plug, RefreshCw, Send, Trash2, Webhook, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/database.types";
import { timeAgo } from "@/lib/time";
import { planMessage } from "@/lib/plans";
import { useConfirm } from "../ui/confirm";
import { useToast } from "../ui/toast";
import { HelpLink } from "@/components/help/help-link";

type Hook = Database["public"]["Tables"]["webhooks"]["Row"];
type Delivery = Database["public"]["Tables"]["webhook_deliveries"]["Row"];
type Kind = "webhook" | "slack";

const MAX_HOOKS = 10;

export const EVENTS = [
  { id: "item.created", label: "An item is added" },
  { id: "item.updated", label: "An item changes (name, group or a column)" },
  { id: "update.created", label: "Someone posts an update" },
  { id: "item.deleted", label: "An item is moved to the trash" },
  { id: "item.restored", label: "An item is restored from the trash" },
] as const;

/** Mirrors the database check: https, a public host name, no port or IP address. */
function urlProblem(kind: Kind, url: string): string | null {
  const u = url.trim();
  if (kind === "slack") {
    return /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+$/.test(u)
      ? null
      : "Paste the Incoming Webhook URL Slack gives you. It starts with https://hooks.slack.com/services/.";
  }
  if (!/^https:\/\//i.test(u)) return "The address must start with https://.";
  let host: string;
  try {
    const parsed = new URL(u);
    if (parsed.port || parsed.username) return "Use the address without a port number or a user name.";
    host = parsed.hostname.toLowerCase();
  } catch {
    return "That isn't a web address.";
  }
  if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return "Use a public host name, not an IP address.";
  if (/\.(local|localhost|internal|lan|home|corp|intranet|test|invalid|example)$/.test(host)) {
    return "Flow can only send to addresses on the public internet.";
  }
  return null;
}

/** Slack URLs are secrets in themselves; show only enough to tell them apart. */
function shownUrl(h: Pick<Hook, "kind" | "url">) {
  if (h.kind === "slack") return `Slack channel ending …${h.url.slice(-6)}`;
  return h.url.replace(/^https:\/\//, "");
}

export function IntegrationsDialog({
  boardId,
  boardName,
  workspaceId,
  onClose,
}: {
  boardId: string;
  boardName: string;
  workspaceId: string | null;
  onClose: () => void;
}) {
  const [hooks, setHooks] = useState<Hook[] | null>(null);
  // Integrations are a Business feature; null while loading.
  const [business, setBusiness] = useState<boolean | null>(null);
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  const ask = useConfirm();

  const load = useCallback(async () => {
    const { data, error } = await createClient()
      .from("webhooks")
      .select("*")
      .eq("board_id", boardId)
      .order("created_at");
    if (error) toast(`Couldn't load integrations: ${error.message}`);
    setHooks(data ?? []);
  }, [boardId, toast]);

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    void createClient()
      .rpc("workspace_usage", { p_workspace: workspaceId })
      .then(({ data }) => !cancelled && setBusiness((data as { plan?: string } | null)?.plan === "business"));
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  useEffect(() => {
    let cancelled = false;
    void createClient()
      .from("webhooks")
      .select("*")
      .eq("board_id", boardId)
      .order("created_at")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) toast(`Couldn't load integrations: ${error.message}`);
        setHooks(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [boardId, toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function toggle(h: Hook) {
    setHooks((l) => l?.map((x) => (x.id === h.id ? { ...x, active: !h.active, failures: h.active ? x.failures : 0 } : x)) ?? l);
    const { error } = await createClient().from("webhooks").update({ active: !h.active }).eq("id", h.id);
    if (error) {
      setHooks((l) => l?.map((x) => (x.id === h.id ? h : x)) ?? l);
      toast(`Couldn't save: ${error.message}`);
    }
  }

  async function remove(h: Hook) {
    if (
      !(await ask({
        title: h.kind === "slack" ? "Disconnect this Slack channel?" : "Delete this webhook?",
        message: "Flow stops sending to it straight away, and its delivery history is deleted.",
      }))
    )
      return;
    setHooks((l) => l?.filter((x) => x.id !== h.id) ?? l);
    const { error } = await createClient().from("webhooks").delete().eq("id", h.id);
    if (error) {
      void load();
      toast(`Couldn't delete: ${error.message}`);
    }
  }

  async function test(h: Hook) {
    const { error } = await createClient().rpc("test_webhook", { p_id: h.id });
    toast(error ? `Couldn't send: ${error.message === "inactive" ? "turn it on first" : planMessage(error.message)}` : "Test sent. Check Recent deliveries in a few seconds.");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 px-4 py-3 sm:py-[8vh]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="integrations-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-line bg-paper shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 id="integrations-title" className="font-serif text-2xl">
              Integrations
            </h2>
            <p className="mt-0.5 text-sm text-grey">
              Send changes on {boardName} to Slack, or to your own systems with a webhook.{" "}
              <Link href="/developers#webhooks" className="text-ink underline underline-offset-2">
                How webhooks work
              </Link>{" "}
              <HelpLink article="integrations" />
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-grey hover:bg-wash">
            <X size={20} />
          </button>
        </header>

        <div className="px-6 py-5">
          {business === false && (
            <div className="mb-4 rounded-lg bg-ochre-tint px-4 py-3 text-sm">
              <p className="font-medium">Integrations are part of the Business plan</p>
              <p className="mt-0.5 text-grey">
                Slack, webhooks and the API work on boards in Business workspaces.
                {hooks && hooks.length > 0 && " The integrations below are paused until this workspace upgrades."}
              </p>
              {workspaceId && (
                <Link href={`/workspaces/${workspaceId}/billing`} className="mt-2 inline-block font-medium underline underline-offset-2">
                  See plans
                </Link>
              )}
            </div>
          )}
          {hooks === null && <p className="text-sm text-grey">Loading…</p>}
          {hooks?.length === 0 && !adding && business !== false && (
            <div className="rounded-lg border border-dashed border-line px-6 py-8 text-center">
              <Plug size={22} className="mx-auto text-ochre" />
              <p className="mt-2 font-serif text-lg">Nothing connected yet</p>
              <p className="mt-1 text-sm text-grey">For example: post to a Slack channel whenever someone changes a status.</p>
            </div>
          )}
          {hooks && hooks.length > 0 && (
            <ul className="space-y-2">
              {hooks.map((h) => (
                <HookRow key={h.id} hook={h} onToggle={() => void toggle(h)} onRemove={() => void remove(h)} onTest={() => void test(h)} />
              ))}
            </ul>
          )}

          {adding ? (
            <AddForm
              boardId={boardId}
              onAdded={(h) => {
                setHooks((l) => [...(l ?? []), h]);
                setAdding(false);
                toast(h.kind === "slack" ? "Slack channel connected" : "Webhook added");
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            hooks !== null &&
            business !== false &&
            (hooks.length < MAX_HOOKS ? (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="mt-4 rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90"
              >
                Add an integration
              </button>
            ) : (
              <p className="mt-4 text-sm text-grey">A board can have up to {MAX_HOOKS} integrations.</p>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function HookRow({ hook: h, onToggle, onRemove, onTest }: { hook: Hook; onToggle: () => void; onRemove: () => void; onTest: () => void }) {
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState(false);
  const [copied, setCopied] = useState(false);
  const Icon = h.kind === "slack" ? Hash : Webhook;
  const off = !h.active;

  return (
    <li className={`rounded-lg border border-line px-4 py-3 ${off ? "bg-wash/60" : ""}`}>
      <div className="flex items-start gap-3">
        <Icon size={16} className={`mt-0.5 shrink-0 ${off ? "text-soft" : "text-ochre"}`} />
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm font-medium ${off ? "text-grey" : ""}`} title={h.kind === "slack" ? undefined : h.url}>
            {shownUrl(h)}
          </p>
          <p className="mt-0.5 text-xs text-grey">
            {h.events.length === EVENTS.length
              ? "Every change"
              : EVENTS.filter((e) => h.events.includes(e.id))
                  .map((e) => e.label.replace(/^An item is |^An item |^Someone /, ""))
                  .join(", ")}
          </p>
          {off && h.failures >= 15 && (
            <p className="mt-1 text-xs text-oxblood">Switched off after repeated failed deliveries. Fix the address, then turn it back on.</p>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={h.active}
          aria-label={h.active ? "Turn off" : "Turn on"}
          onClick={onToggle}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${h.active ? "bg-[var(--label-sage)]" : "bg-line"}`}
        >
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-paper shadow transition-[left] ${h.active ? "left-[18px]" : "left-0.5"}`} />
        </button>
        <button type="button" aria-label="Delete integration" onClick={onRemove} className="rounded p-0.5 text-grey hover:text-oxblood">
          <Trash2 size={15} />
        </button>
      </div>

      <div className="ml-7 mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-grey hover:text-ink" aria-expanded={open}>
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Recent deliveries
        </button>
        <button type="button" onClick={onTest} disabled={off} className="flex items-center gap-1 text-grey hover:text-ink disabled:opacity-40">
          <Send size={12} /> Send a test
        </button>
        {h.kind === "webhook" && (
          <button type="button" onClick={() => setSecret((s) => !s)} className="flex items-center gap-1 text-grey hover:text-ink" aria-expanded={secret}>
            {secret ? <EyeOff size={12} /> : <Eye size={12} />} Signing secret
          </button>
        )}
      </div>
      {secret && (
        <div className="ml-7 mt-2 flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-wash px-2 py-1 font-mono text-xs" aria-label="Signing secret">
            {h.secret}
          </code>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(h.secret).then(() => setCopied(true))}
            className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs hover:bg-wash"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      {open && <Deliveries hookId={h.id} />}
    </li>
  );
}

const STATUS: Record<string, { label: string; className: string }> = {
  delivered: { label: "Delivered", className: "text-[var(--label-sage)]" },
  sending: { label: "Sending", className: "text-grey" },
  pending: { label: "Will retry", className: "text-ochre" },
  failed: { label: "Failed", className: "text-oxblood" },
};

function Deliveries({ hookId }: { hookId: string }) {
  const [list, setList] = useState<Delivery[] | null>(null);
  const [tick, setTick] = useState(0);
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;
    void createClient()
      .from("webhook_deliveries")
      .select("*")
      .eq("webhook_id", hookId)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => {
        if (!cancelled) setList(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [hookId, tick]);

  async function resend(d: Delivery) {
    const { error } = await createClient().rpc("redeliver_webhook", { p_delivery: d.id });
    if (error) toast(`Couldn't resend: ${error.message === "inactive" ? "turn it on first" : planMessage(error.message)}`);
    else {
      toast("Sent again");
      setTick((t) => t + 1);
    }
  }

  return (
    <div className="ml-7 mt-2 rounded-md border border-line">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
        <p className="text-xs text-grey">Last 20, kept for 14 days</p>
        <button type="button" onClick={() => setTick((t) => t + 1)} aria-label="Refresh deliveries" className="rounded p-0.5 text-grey hover:text-ink">
          <RefreshCw size={12} />
        </button>
      </div>
      {list === null && <p className="px-3 py-2 text-xs text-grey">Loading…</p>}
      {list?.length === 0 && <p className="px-3 py-2 text-xs text-grey">Nothing sent yet.</p>}
      {list && list.length > 0 && (
        <ul className="divide-y divide-line">
          {list.map((d) => {
            const s = STATUS[d.status] ?? STATUS.sending;
            return (
              <li key={d.id} className="flex items-center gap-3 px-3 py-1.5 text-xs">
                <span className="w-28 shrink-0 font-mono">{d.event}</span>
                <span className={`w-20 shrink-0 font-medium ${s.className}`}>{s.label}</span>
                <span className="min-w-0 flex-1 truncate text-grey" title={d.response_body ?? undefined}>
                  {d.response_status ? `HTTP ${d.response_status}` : (d.response_body ?? "")}
                  {d.attempts > 1 ? ` · ${d.attempts} attempts` : ""}
                </span>
                <span className="shrink-0 text-grey">{timeAgo(d.created_at)}</span>
                {(d.status === "failed" || d.status === "delivered") && (
                  <button type="button" onClick={() => void resend(d)} className="shrink-0 text-grey underline underline-offset-2 hover:text-ink">
                    Resend
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function AddForm({ boardId, onAdded, onCancel }: { boardId: string; onAdded: (h: Hook) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<Kind>("slack");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(EVENTS.map((e) => e.id));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const problem = urlProblem(kind, url);
    if (problem) return setError(problem);
    if (events.length === 0) return setError("Pick at least one thing to send.");
    setError(null);
    setSaving(true);
    const { data, error: err } = await createClient()
      .from("webhooks")
      .insert({ board_id: boardId, kind, url: url.trim(), events })
      .select("*")
      .single();
    setSaving(false);
    if (err) {
      setError(err.code === "23514" ? "Flow can't send to that address." : `Couldn't save: ${err.message}`);
      return;
    }
    onAdded(data);
  }

  return (
    <form onSubmit={(e) => void save(e)} className="mt-4 space-y-4 rounded-lg border border-line bg-wash/50 p-4">
      <fieldset>
        <legend className="text-sm font-medium">Send to</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(
            [
              ["slack", "A Slack channel", Hash],
              ["webhook", "A webhook (your own system)", Webhook],
            ] as const
          ).map(([k, label, Icon]) => (
            <label
              key={k}
              className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${kind === k ? "border-ink bg-paper" : "border-line"}`}
            >
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              <Icon size={14} /> {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="hook-url" className="block text-sm font-medium">
          {kind === "slack" ? "Slack webhook URL" : "Address to send to"}
        </label>
        <input
          id="hook-url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={kind === "slack" ? "https://hooks.slack.com/services/…" : "https://example.com/flow-webhook"}
          className="w-full rounded-md border border-line bg-paper px-3 py-2 font-mono text-sm outline-none focus:border-ink"
          autoComplete="off"
          spellCheck={false}
        />
        {kind === "slack" ? (
          <p className="text-xs text-grey">
            In Slack, add the Incoming Webhooks app to the channel and copy the URL it gives you.
          </p>
        ) : (
          <p className="text-xs text-grey">Flow sends a signed JSON POST for each change. You&apos;ll find the signing secret here once it&apos;s saved.</p>
        )}
      </div>

      <fieldset>
        <legend className="text-sm font-medium">Send when</legend>
        <div className="mt-2 space-y-1.5">
          {EVENTS.map((ev) => (
            <label key={ev.id} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={events.includes(ev.id)}
                onChange={(e) => setEvents((list) => (e.target.checked ? [...list, ev.id] : list.filter((x) => x !== ev.id)))}
                className="h-4 w-4 accent-[var(--ink)]"
              />
              {ev.label}
            </label>
          ))}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-oxblood">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-40">
          {saving ? "Saving…" : kind === "slack" ? "Connect channel" : "Add webhook"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-md border border-line px-4 py-2 text-sm hover:bg-wash">
          Cancel
        </button>
      </div>
    </form>
  );
}
