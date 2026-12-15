"use client";

import { useEffect, useRef, useState } from "react";
import { useReadOnly } from "./read-only";

type Props = {
  value: string;
  onSave: (value: string) => void;
  /** Called when editing ends without a change. */
  onCancel?: () => void;
  className?: string;
  inputClassName?: string;
  placeholder?: string;
  /** Start in edit mode (used right after creating something). */
  autoEdit?: boolean;
  allowEmpty?: boolean;
  multiline?: boolean;
  maxLength?: number;
};

/** Text that turns into an input on click. Enter saves, Escape cancels. */
export function EditableText({
  value,
  onSave,
  onCancel,
  className = "",
  inputClassName = "",
  placeholder,
  autoEdit,
  allowEmpty,
  maxLength = 255,
}: Props) {
  const readOnly = useReadOnly();
  const [editing, setEditing] = useState(Boolean(autoEdit) && !readOnly);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  // Enter and the blur that follows must not both save.
  const settled = useRef(false);

  useEffect(() => {
    if (editing) {
      settled.current = false;
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  function commit() {
    if (settled.current) return;
    settled.current = true;
    setEditing(false);
    const next = draft.trim();
    if ((!next && !allowEmpty) || next === value) {
      setDraft(value);
      onCancel?.();
      return;
    }
    onSave(next);
  }

  if (readOnly) {
    return value ? <span className={`min-w-0 truncate border border-transparent px-1.5 ${className}`}>{value}</span> : null;
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        maxLength={maxLength}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            e.preventDefault();
            settled.current = true;
            setDraft(value);
            setEditing(false);
            onCancel?.();
          }
        }}
        onClick={(e) => e.stopPropagation()}
        className={`min-w-0 rounded border border-ink bg-paper px-1.5 outline-none ${inputClassName}`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setDraft(value);
        setEditing(true);
      }}
      className={`min-w-0 truncate rounded border border-transparent px-1.5 text-left hover:border-line ${className}`}
    >
      {value || <span className="text-soft">{placeholder}</span>}
    </button>
  );
}
