"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

type Props = {
  label?: string;
  id?: string;
  name?: string;
  autoComplete: "current-password" | "new-password";
  /** Shown at the right of the label row, e.g. a "Forgot password?" link. */
  aside?: React.ReactNode;
  autoFocus?: boolean;
};

/**
 * Password input with an eye button to show or hide what's typed.
 * No length or complexity rules: Supabase Auth enforces its own minimum.
 */
export function PasswordInput({ label = "Password", id = "password", name = "password", autoComplete, aside, autoFocus }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="block text-sm font-medium">
          {label}
        </label>
        {aside}
      </div>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          required
          className="w-full rounded-md border border-line bg-paper py-2 pl-3 pr-11 outline-none transition-colors focus:border-ink"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-grey hover:text-ink"
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  );
}
