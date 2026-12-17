"use client";

import { ArrowDown, ArrowUp, Check, Copy, ExternalLink, FileInput } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { siteUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import { FORM_TYPES, type BoardForm, type Column, type FormField } from "@/lib/types";
import { useToast } from "../ui/toast";
import type { BoardApi } from "./use-board";
import { HelpLink } from "@/components/help/help-link";

type Patch = Partial<Pick<BoardForm, "title" | "description" | "name_label" | "success_message" | "fields" | "group_id" | "enabled">>;

/**
 * The board's public form: which columns it asks for, in what order, and where
 * answers land. Anyone with the link can fill it in once it's switched on.
 */
export function FormView({ api }: { api: BoardApi }) {
  const [form, setForm] = useState<BoardForm | null | undefined>(undefined);
  const toast = useToast();
  const boardId = api.board.id;

  useEffect(() => {
    let cancelled = false;
    void createClient()
      .from("board_forms")
      .select("*")
      .eq("board_id", boardId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) toast(`Couldn't load the form: ${error.message}`);
        setForm((data as BoardForm | null) ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [boardId, toast]);

  const save = useCallback(
    async (patch: Patch) => {
      if (!form) return;
      const before = form;
      setForm({ ...form, ...patch });
      const { error } = await createClient()
        .from("board_forms")
        .update({ ...patch, fields: patch.fields as NonNullable<Json> | undefined })
        .eq("id", form.id);
      if (error) {
        setForm(before);
        toast(`Couldn't save the form: ${error.message}`);
      }
    },
    [form, toast],
  );

  async function create() {
    const fields: FormField[] = api.columns
      .filter((c) => FORM_TYPES.includes(c.type))
      .map((c) => ({ column_id: c.id, required: false }));
    const { data, error } = await createClient()
      .from("board_forms")
      .insert({ board_id: boardId, title: api.board.name, fields: fields as NonNullable<Json> })
      .select("*")
      .single();
    if (error) return toast(`Couldn't create the form: ${error.message}`);
    setForm(data as BoardForm);
  }

  if (form === undefined) return <p className="px-8 py-10 text-grey">Loading form…</p>;

  if (form === null) {
    return (
      <div className="mx-auto max-w-lg px-8 py-16 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-ochre-tint text-ochre">
          <FileInput size={22} />
        </span>
        <h2 className="mt-4 font-serif text-2xl">Collect requests with a form</h2>
        <p className="mt-2 text-grey">
          Share a link, and every answer becomes a new {api.board.item_label.toLowerCase()} on this board. People
          don&apos;t need a Flow account to fill it in. <HelpLink article="forms" />
        </p>
        <button
          type="button"
          onClick={() => void create()}
          className="mt-6 rounded-md bg-black px-4 py-2 text-sm font-medium text-cream hover:opacity-90"
        >
          Create form
        </button>
      </div>
    );
  }

  return <FormEditor api={api} form={form} onSave={save} />;
}

function FormEditor({ api, form, onSave }: { api: BoardApi; form: BoardForm; onSave: (p: Patch) => Promise<void> }) {
  const [copied, setCopied] = useState(false);
  const url = `${siteUrl()}/f/${form.id}`;
  const usable = api.columns.filter((c) => FORM_TYPES.includes(c.type));
  const unusable = api.columns.filter((c) => !FORM_TYPES.includes(c.type));
  // Fields whose column still exists, in form order, then the columns not asked yet.
  const fields = form.fields.filter((f) => usable.some((c) => c.id === f.column_id));
  const asked = new Set(fields.map((f) => f.column_id));
  const notAsked = usable.filter((c) => !asked.has(c.id));

  const setFields = (next: FormField[]) => void onSave({ fields: next });
  const updateField = (id: string, patch: Partial<FormField>) =>
    setFields(fields.map((f) => (f.column_id === id ? { ...f, ...patch } : f)));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= fields.length) return;
    const next = [...fields];
    [next[i], next[j]] = [next[j], next[i]];
    setFields(next);
  };

  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 md:px-8 py-8">
        {/* Sharing */}
        <section className="rounded-lg border border-line bg-paper p-5">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={form.enabled}
                aria-label="Accept responses"
                onClick={() => void onSave({ enabled: !form.enabled })}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${form.enabled ? "bg-[var(--label-sage)]" : "bg-line"}`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-paper shadow transition-[left] ${form.enabled ? "left-[22px]" : "left-0.5"}`}
                />
              </button>
              <span>
                <span className="block font-medium">{form.enabled ? "Accepting responses" : "Form is off"}</span>
                <span className="block text-sm text-grey">
                  {form.enabled ? "Anyone with the link can submit." : "Turn it on to share the link."}
                </span>
              </span>
            </label>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                disabled={!form.enabled}
                onClick={() => {
                  void navigator.clipboard.writeText(url).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  });
                }}
                className="flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm hover:bg-wash disabled:opacity-50"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy link"}
              </button>
              <a
                href={`/f/${form.id}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-disabled={!form.enabled}
                className={`flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm hover:bg-wash ${form.enabled ? "" : "pointer-events-none opacity-50"}`}
              >
                <ExternalLink size={15} /> Open form
              </a>
            </div>
          </div>
          {form.enabled && (
            <p className="mt-3 truncate rounded-md bg-wash px-3 py-1.5 font-mono text-xs text-grey" title={url}>
              {url}
            </p>
          )}
        </section>

        {/* The form itself, as people will see it */}
        <section className="mt-6 rounded-lg border border-line bg-paper p-6">
          <TextSetting
            label="Title"
            value={form.title}
            placeholder={api.board.name}
            maxLength={200}
            className="font-serif text-2xl"
            onSave={(title) => void onSave({ title })}
          />
          <TextSetting
            label="Description"
            value={form.description}
            placeholder="Tell people what this form is for (optional)"
            maxLength={2000}
            multiline
            className="mt-3 text-sm"
            onSave={(description) => void onSave({ description })}
          />

          <h3 className="mb-2 mt-6 text-xs font-medium uppercase tracking-wide text-grey">Questions</h3>
          <ol className="space-y-2">
            <li className="flex items-center gap-3 rounded-md border border-line px-3 py-2">
              <span className="w-28 shrink-0 text-xs text-grey">{api.board.item_label} name</span>
              <TextSetting
                label={`Question for the ${api.board.item_label.toLowerCase()} name`}
                value={form.name_label}
                placeholder="Name"
                maxLength={120}
                className="min-w-0 flex-1 text-sm"
                onSave={(name_label) => void onSave({ name_label: name_label || "Name" })}
                hideLabel
              />
              <span className="text-xs text-grey">Always required</span>
            </li>
            {fields.map((f, i) => {
              const col = usable.find((c) => c.id === f.column_id)!;
              return (
                <li key={f.column_id} className="flex items-center gap-3 rounded-md border border-line px-3 py-2">
                  <span className="w-28 shrink-0 truncate text-xs text-grey" title={col.title}>
                    {col.title}
                  </span>
                  <TextSetting
                    label={`Question for ${col.title}`}
                    value={f.label ?? ""}
                    placeholder={col.title}
                    maxLength={200}
                    className="min-w-0 flex-1 text-sm"
                    onSave={(label) => updateField(f.column_id, { label: label || undefined })}
                    hideLabel
                  />
                  <label className="flex items-center gap-1.5 text-xs text-grey">
                    <input
                      type="checkbox"
                      checked={Boolean(f.required)}
                      onChange={(e) => updateField(f.column_id, { required: e.target.checked })}
                    />
                    Required
                  </label>
                  <span className="flex">
                    <IconButton label={`Move ${col.title} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp size={14} />
                    </IconButton>
                    <IconButton label={`Move ${col.title} down`} disabled={i === fields.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown size={14} />
                    </IconButton>
                  </span>
                  <button
                    type="button"
                    onClick={() => setFields(fields.filter((x) => x.column_id !== f.column_id))}
                    className="text-xs text-grey hover:text-oxblood"
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ol>

          {notAsked.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-grey">Add a question:</span>
              {notAsked.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFields([...fields, { column_id: c.id, required: false }])}
                  className="rounded-full border border-line px-2.5 py-0.5 text-xs hover:bg-wash"
                >
                  + {c.title}
                </button>
              ))}
            </div>
          )}
          {unusable.length > 0 && (
            <p className="mt-3 text-xs text-grey">
              {listTitles(unusable)} can&apos;t be asked on a public form, because{" "}
              {unusable.length === 1 ? "it holds" : "they hold"} people or files from your workspace.
            </p>
          )}
        </section>

        {/* Where answers go */}
        <section className="mt-6 grid gap-4 rounded-lg border border-line bg-paper p-6 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">New {api.board.item_label.toLowerCase()}s go to</span>
            <select
              value={form.group_id ?? ""}
              onChange={(e) => void onSave({ group_id: e.target.value || null })}
              className="w-full rounded-md border border-line bg-paper px-2 py-1.5"
            >
              <option value="">The first group ({api.groups[0]?.title ?? "none"})</option>
              {api.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </label>
          <div className="text-sm">
            <span className="mb-1 block font-medium">After submitting, people see</span>
            <TextSetting
              label="Thank-you message"
              value={form.success_message}
              placeholder="Thanks, your response has been sent."
              maxLength={500}
              multiline
              className="text-sm"
              onSave={(success_message) => void onSave({ success_message })}
              hideLabel
            />
          </div>
        </section>
      </div>
    </div>
  );
}

function listTitles(cols: Column[]) {
  const names = cols.map((c) => `“${c.title}”`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded p-1 text-grey hover:bg-wash hover:text-ink disabled:opacity-30"
    >
      {children}
    </button>
  );
}

/** A setting that saves when focus leaves it, not on every keystroke. */
function TextSetting({
  label,
  value,
  placeholder,
  maxLength,
  multiline,
  className = "",
  onSave,
  hideLabel,
}: {
  label: string;
  value: string;
  placeholder?: string;
  maxLength: number;
  multiline?: boolean;
  className?: string;
  onSave: (v: string) => void;
  hideLabel?: boolean;
}) {
  const common = {
    defaultValue: value,
    placeholder,
    maxLength,
    "aria-label": label,
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const v = e.target.value.trim();
      if (v !== value) onSave(v);
    },
    className: `w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 outline-none hover:border-line focus:border-ink placeholder:text-soft ${className}`,
  };
  return (
    <div className={hideLabel ? "min-w-0 flex-1" : ""}>
      {!hideLabel && <span className="sr-only">{label}</span>}
      {multiline ? (
        // key: re-mount when the saved value changes (e.g. a failed save rolled back)
        <textarea key={value} {...common} rows={2} className={`${common.className} resize-none`} />
      ) : (
        <input
          key={value}
          {...common}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
      )}
    </div>
  );
}
