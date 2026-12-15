"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type Options = {
  title: string;
  message?: string;
  /** Label of the button that goes ahead. Default "Delete". */
  confirmLabel?: string;
  /** Destructive actions get an oxblood button. Default true. */
  danger?: boolean;
  /** Only an "OK" button: a message, not a question. */
  notice?: boolean;
};

type Ask = (options: Options) => Promise<boolean>;

const ConfirmContext = createContext<Ask>(async () => false);

/** In-app replacement for window.confirm / window.alert: `if (!(await confirm({ title }))) return;` */
export function useConfirm() {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [request, setRequest] = useState<(Options & { resolve: (ok: boolean) => void }) | null>(null);

  const ask = useCallback<Ask>(
    (options) =>
      new Promise<boolean>((resolve) => {
        setRequest((current) => {
          current?.resolve(false);
          return { ...options, resolve };
        });
      }),
    [],
  );

  const settle = useCallback(
    (ok: boolean) => {
      request?.resolve(ok);
      setRequest(null);
    },
    [request],
  );

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {request && <ConfirmDialog options={request} onSettle={settle} />}
    </ConfirmContext.Provider>
  );
}

function ConfirmDialog({ options, onSettle }: { options: Options; onSettle: (ok: boolean) => void }) {
  const { title, message, confirmLabel = "Delete", danger = true, notice = false } = options;
  const cancelRef = useRef<HTMLButtonElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // Destructive questions start on Cancel, so a stray Enter doesn't delete anything.
    (notice || !danger ? okRef : cancelRef).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onSettle(false);
      }
      if (e.key === "Tab") {
        // Keep focus inside the dialog.
        const buttons = [cancelRef.current, okRef.current].filter(Boolean) as HTMLElement[];
        const i = buttons.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        buttons[(i + (e.shiftKey ? buttons.length - 1 : 1)) % buttons.length]?.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      previous?.focus?.();
    };
  }, [danger, notice, onSettle]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/30 px-4" onClick={() => onSettle(false)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby={message ? "confirm-message" : undefined}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl border border-line bg-paper p-6 text-ink shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <h2 id="confirm-title" className="font-serif text-xl leading-snug">
          {title}
        </h2>
        {message && (
          <p id="confirm-message" className="mt-2 text-sm leading-relaxed text-grey">
            {message}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-2">
          {!notice && (
            <button
              ref={cancelRef}
              type="button"
              onClick={() => onSettle(false)}
              className="rounded-md border border-line px-4 py-1.5 text-sm hover:bg-wash"
            >
              Cancel
            </button>
          )}
          <button
            ref={okRef}
            type="button"
            onClick={() => onSettle(true)}
            className={`rounded-md px-4 py-1.5 text-sm font-medium hover:opacity-90 ${
              danger && !notice ? "bg-[var(--label-oxblood)] text-white" : "bg-black text-cream"
            }`}
          >
            {notice ? "OK" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
