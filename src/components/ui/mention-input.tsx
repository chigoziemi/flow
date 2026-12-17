"use client";

import { useImperativeHandle, useMemo, useRef, useState } from "react";
import { mentionName, serialize, type Mention } from "@/lib/mentions";
import type { Member } from "@/lib/types";
import { Avatar } from "./avatar";

export type MentionInputHandle = { focus: () => void; clear: () => void };

type Props = {
  members: Member[];
  initialText?: string;
  initialMentions?: Mention[];
  placeholder?: string;
  /** Called with the serialized body (mentions as tokens). */
  onSubmit: (body: string) => void;
  onCancel?: () => void;
  submitLabel: string;
  pending?: boolean;
  autoFocus?: boolean;
  ref?: React.Ref<MentionInputHandle>;
};

/**
 * Textarea where typing "@" suggests teammates. Picked people show as "@Name";
 * their ids are kept alongside and swapped in as tokens when the update is posted.
 */
export function MentionInput({
  members,
  initialText = "",
  initialMentions = [],
  placeholder,
  onSubmit,
  onCancel,
  submitLabel,
  pending,
  autoFocus,
  ref,
}: Props) {
  const [text, setText] = useState(initialText);
  const [mentions, setMentions] = useState<Mention[]>(initialMentions);
  const [query, setQuery] = useState<{ start: number; q: string } | null>(null);
  const [active, setActive] = useState(0);
  const area = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(ref, () => ({
    focus: () => area.current?.focus(),
    clear: () => {
      setText("");
      setMentions([]);
      setQuery(null);
    },
  }));

  const suggestions = useMemo(() => {
    if (!query) return [];
    const q = query.q.toLowerCase();
    return members
      .filter((m) => `${m.full_name ?? ""} ${m.email ?? ""}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [members, query]);

  function detect(value: string, caret: number) {
    const before = value.slice(0, caret);
    const match = /(^|\s)@([^\s@]{0,30})$/.exec(before);
    if (match) {
      setQuery({ start: caret - match[2].length - 1, q: match[2] });
      setActive(0);
    } else setQuery(null);
  }

  function pick(m: Member) {
    if (!query) return;
    const name = mentionName(m.full_name || m.email || "someone");
    const caret = area.current?.selectionStart ?? text.length;
    const next = `${text.slice(0, query.start)}@${name} ${text.slice(caret)}`;
    setText(next);
    setMentions((list) => (list.some((x) => x.id === m.id) ? list : [...list, { id: m.id, name }]));
    setQuery(null);
    const pos = query.start + name.length + 2;
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(pos, pos);
    });
  }

  function submit() {
    const body = serialize(text.trim(), mentions.filter((m) => text.includes(`@${m.name}`)));
    if (!body || pending) return;
    onSubmit(body);
  }

  return (
    <div className="relative">
      <textarea
        ref={area}
        value={text}
        autoFocus={autoFocus}
        placeholder={placeholder}
        rows={3}
        maxLength={8000}
        onChange={(e) => {
          setText(e.target.value);
          detect(e.target.value, e.target.selectionStart);
        }}
        onClick={(e) => detect(text, e.currentTarget.selectionStart)}
        onKeyDown={(e) => {
          if (query && suggestions.length) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((a) => (a + step + suggestions.length) % suggestions.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(suggestions[active]);
              return;
            }
          }
          if (e.key === "Escape") {
            if (query) setQuery(null);
            else onCancel?.();
            return;
          }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
        className="block w-full resize-y rounded-md border border-line bg-paper px-3 py-2 text-sm leading-relaxed outline-none placeholder:text-soft focus:border-ink"
      />

      {query && suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label="Mention someone"
          className="absolute left-2 top-full z-20 mt-1 w-64 rounded-lg border border-line bg-paper p-1 shadow-[0_8px_30px_rgba(0,0,0,0.12)]"
        >
          {suggestions.map((m, i) => (
            <li key={m.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(m);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm ${i === active ? "bg-wash" : ""}`}
              >
                <Avatar member={m} size={22} />
                <span className="min-w-0">
                  <span className="block truncate">{m.full_name || m.email}</span>
                  {m.full_name && <span className="block truncate text-xs text-grey">{m.email}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-grey">Type @ to mention someone<span className="[@media(hover:none)]:hidden"> · Ctrl+Enter to post</span></span>
        <div className="flex gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="rounded-md px-3 py-1.5 text-sm hover:bg-wash">
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={pending || !text.trim()}
            className="rounded-md bg-black px-3.5 py-1.5 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50"
          >
            {pending ? "Posting…" : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
