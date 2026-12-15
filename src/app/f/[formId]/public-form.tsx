"use client";

import { CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { colorVar, onColor } from "@/lib/colors";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/database.types";
import type { ColumnType, StatusLabel } from "@/lib/types";
import { EMAIL_RE, normalizeLink } from "@/lib/values";

export type PublicField = {
  column_id: string;
  label: string;
  required: boolean;
  type: ColumnType;
  labels: StatusLabel[] | null;
  unit: string | null;
};

export type PublicFormData = {
  id: string;
  title: string;
  description: string;
  name_label: string;
  success_message: string;
  fields: PublicField[];
};

type Answer = string | number | boolean | { from: string; to: string } | null;

const MESSAGES: Record<string, string> = {
  missing: "Please answer this question.",
  invalid_email: "Please enter a valid email address.",
  invalid_link: "Please enter a web address, like example.com.",
  invalid_number: "Please enter a number.",
  invalid_date: "Please pick a date.",
  invalid_range: "The end date can't be before the start date.",
  invalid_option: "Please pick one of the options.",
  too_long: "That answer is too long.",
};

export function PublicForm({ form }: { form: PublicFormData }) {
  const [name, setName] = useState("");
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  const set = (id: string, v: Answer) => {
    setAnswers((a) => ({ ...a, [id]: v }));
    setErrors((e) => ({ ...e, [id]: "" }));
  };

  /** Checked here for quick feedback; the server checks everything again. */
  function validate() {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = MESSAGES.missing;
    for (const f of form.fields) {
      const v = answers[f.column_id];
      const empty = v === undefined || v === null || v === "" || v === false;
      if (empty) {
        if (f.required) errs[f.column_id] = MESSAGES.missing;
        continue;
      }
      if (f.type === "email" && !EMAIL_RE.test(String(v))) errs[f.column_id] = MESSAGES.invalid_email;
      if (f.type === "link" && !normalizeLink(String(v))) errs[f.column_id] = MESSAGES.invalid_link;
      if (f.type === "timeline") {
        const r = v as { from: string; to: string };
        if (!r.from || !r.to) errs[f.column_id] = f.required || r.from || r.to ? "Please pick both dates." : "";
        else if (r.from > r.to) errs[f.column_id] = MESSAGES.invalid_range;
      }
    }
    return Object.fromEntries(Object.entries(errs).filter(([, m]) => m));
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    // A field people can't see: only bots fill it in. Pretend it worked.
    if ((new FormData(e.currentTarget).get("website") as string)?.trim()) return setDone(true);

    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const payload: Record<string, Answer> = {};
    for (const f of form.fields) {
      let v = answers[f.column_id];
      if (v === undefined || v === "" || v === false) continue;
      if (f.type === "link" && typeof v === "string") v = normalizeLink(v);
      if (f.type === "timeline" && v && typeof v === "object" && (!v.from || !v.to)) continue;
      payload[f.column_id] = v;
    }

    setPending(true);
    const { error } = await createClient().rpc("submit_form", {
      p_form_id: form.id,
      p_name: name.trim(),
      p_answers: payload as Json,
    });
    setPending(false);
    if (!error) return setDone(true);

    const [code, field] = error.message.split(":");
    if (code === "form_closed") setFormError("This form has just been closed, so your answers weren't sent.");
    else if (code === "rate_limited") setFormError("Lots of people are answering right now. Please try again in a minute.");
    else if (field) setErrors({ [field === "name" ? "name" : field]: MESSAGES[code] ?? "Please check this answer." });
    else setFormError("Something went wrong, and your answers weren't sent. Please try again.");
  }

  if (done) {
    return (
      <div className="rounded-lg border border-line bg-paper px-8 py-16 text-center">
        <CheckCircle2 size={40} className="mx-auto text-[var(--label-sage)]" />
        <p className="mt-4 font-serif text-3xl">{form.success_message || "Thanks, your response has been sent."}</p>
        <button
          type="button"
          onClick={() => {
            setName("");
            setAnswers({});
            setDone(false);
          }}
          className="mt-6 text-sm text-link underline-offset-2 hover:underline"
        >
          Send another response
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="rounded-lg border border-line bg-paper">
      <header className="border-b border-line px-8 pb-6 pt-8" style={{ boxShadow: "inset 0 5px 0 var(--label-oxblood)" }}>
        <h1 className="font-serif text-3xl leading-tight">{form.title}</h1>
        {form.description && <p className="mt-2 whitespace-pre-line text-grey">{form.description}</p>}
      </header>

      <div className="space-y-6 px-8 py-8">
        <Question id="q-name" label={form.name_label} required error={errors.name}>
          <input
            id="q-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrors((x) => ({ ...x, name: "" }));
            }}
            maxLength={255}
            className={inputClass(errors.name)}
          />
        </Question>

        {form.fields.map((f) => (
          <Question key={f.column_id} id={`q-${f.column_id}`} label={f.label} required={f.required} error={errors[f.column_id]}>
            <FieldInput field={f} value={answers[f.column_id] ?? null} onChange={(v) => set(f.column_id, v)} invalid={Boolean(errors[f.column_id])} />
          </Question>
        ))}

        {/* Honeypot */}
        <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        {formError && (
          <p role="alert" className="rounded-md bg-oxblood-tint px-3 py-2 text-sm text-oxblood">
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-black px-5 py-2 font-medium text-cream hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Sending…" : "Submit"}
        </button>
      </div>
    </form>
  );
}

function inputClass(error?: string) {
  return `w-full rounded-md border bg-paper px-3 py-2 outline-none focus:border-ink ${error ? "border-oxblood" : "border-line"}`;
}

function Question({
  id,
  label,
  required,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
        {required && (
          <span className="text-oxblood" aria-label="required">
            {" "}
            *
          </span>
        )}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-oxblood">
          {error}
        </p>
      )}
    </div>
  );
}

function FieldInput({
  field,
  value,
  onChange,
  invalid,
}: {
  field: PublicField;
  value: Answer;
  onChange: (v: Answer) => void;
  invalid: boolean;
}) {
  const id = `q-${field.column_id}`;
  const cls = inputClass(invalid ? "x" : undefined);
  const described = invalid ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};

  switch (field.type) {
    case "status":
      return (
        <div id={id} role="radiogroup" aria-label={field.label} className="flex flex-wrap gap-2">
          {(field.labels ?? []).map((l) => {
            const on = value === l.id;
            return (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(on ? null : l.id)}
                className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${on ? "border-transparent" : "border-line hover:bg-wash"}`}
                style={on ? { background: colorVar(l.color), color: onColor(l.color) } : undefined}
              >
                {l.text || "—"}
              </button>
            );
          })}
        </div>
      );
    case "checkbox":
      return (
        <label className="flex items-center gap-2">
          <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4" />
          <span className="text-sm">Yes</span>
        </label>
      );
    case "number":
      return (
        <div className="flex items-center gap-2">
          {field.unit && <span className="text-grey">{field.unit}</span>}
          <input
            id={id}
            type="number"
            step="any"
            inputMode="decimal"
            value={typeof value === "number" ? value : ""}
            onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
            className={cls}
            {...described}
          />
        </div>
      );
    case "date":
      return (
        <input
          id={id}
          type="date"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value || null)}
          className={`${cls} w-auto`}
          {...described}
        />
      );
    case "timeline": {
      const r = value && typeof value === "object" ? value : { from: "", to: "" };
      return (
        <div id={id} className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label={`${field.label}: start`}
            value={r.from}
            onChange={(e) => onChange({ ...r, from: e.target.value })}
            className={`${cls} w-auto`}
          />
          <span className="text-grey">to</span>
          <input
            type="date"
            aria-label={`${field.label}: end`}
            value={r.to}
            min={r.from || undefined}
            onChange={(e) => onChange({ ...r, to: e.target.value })}
            className={`${cls} w-auto`}
          />
        </div>
      );
    }
    case "email":
      return (
        <input
          id={id}
          type="email"
          autoComplete="email"
          maxLength={254}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          className={cls}
          {...described}
        />
      );
    case "link":
      return (
        <input
          id={id}
          type="url"
          inputMode="url"
          placeholder="example.com"
          maxLength={2000}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          className={cls}
          {...described}
        />
      );
    default:
      return (
        <textarea
          id={id}
          rows={3}
          maxLength={2000}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          className={`${cls} resize-y`}
          {...described}
        />
      );
  }
}
