"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

/** True when a key press belongs to something else: typing, a modifier, or an open dialog. */
export function ignoreShortcut(e: KeyboardEvent) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return true;
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return true;
  return Boolean(document.querySelector('[aria-modal="true"]'));
}

const GO: Record<string, { href: string; label: string }> = {
  h: { href: "/home", label: "Home" },
  m: { href: "/my-work", label: "My work" },
  t: { href: "/trash", label: "Trash" },
  a: { href: "/archive", label: "Archive" },
  s: { href: "/settings", label: "Account settings" },
};

const GROUPS: { title: string; keys: [string[], string][] }[] = [
  {
    title: "Anywhere",
    keys: [
      [["Ctrl", "K"], "Search boards, items and people"],
      [["?"], "Show these shortcuts"],
      ...Object.entries(GO).map(([k, v]) => [["G", k.toUpperCase()], `Go to ${v.label}`] as [string[], string]),
    ],
  },
  {
    title: "On a board",
    keys: [
      [["N"], "New item at the top of the first group"],
      [["/"], "Search this board"],
      [["Esc"], "Close the open item or dialog"],
    ],
  },
];

const OpenContext = createContext<() => void>(() => {});

/** Opens the keyboard shortcuts panel (for the account menu). */
export function useShortcutsHelp() {
  return useContext(OpenContext);
}

/** App-wide shortcuts: "?" for help and "G then a letter" to jump between pages. */
export function ShortcutsProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pendingG = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // "?" needs Shift on most keyboards; ignoreShortcut doesn't mind Shift.
      if (e.key === "?" && !ignoreShortcut(e)) {
        e.preventDefault();
        setOpen(true);
        return;
      }
      if (ignoreShortcut(e) || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (pendingG.current && Date.now() - pendingG.current < 1200 && GO[key]) {
        e.preventDefault();
        pendingG.current = 0;
        router.push(GO[key].href);
        return;
      }
      pendingG.current = key === "g" ? Date.now() : 0;
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router]);

  const show = useCallback(() => setOpen(true), []);

  return (
    <OpenContext.Provider value={show}>
      {children}
      {open && <ShortcutsDialog onClose={() => setOpen(false)} />}
    </OpenContext.Provider>
  );
}

function Key({ children }: { children: string }) {
  return (
    <kbd className="inline-flex min-w-6 items-center justify-center rounded border border-line bg-wash px-1.5 py-0.5 font-mono text-xs">
      {children}
    </kbd>
  );
}

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 px-4 py-3 sm:py-[10vh]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl border border-line bg-paper shadow-[0_24px_60px_rgba(0,0,0,0.25)]"
      >
        <header className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 id="shortcuts-title" className="font-serif text-2xl">
            Keyboard shortcuts
          </h2>
          <button ref={close} type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-grey hover:bg-wash">
            <X size={20} />
          </button>
        </header>
        <div className="space-y-5 px-6 py-5">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-grey">{g.title}</h3>
              <ul className="space-y-1.5">
                {g.keys.map(([keys, label]) => (
                  <li key={label} className="flex items-center justify-between gap-4 text-sm">
                    <span>{label}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {keys.map((k, i) => (
                        <span key={k + i} className="flex items-center gap-1">
                          {i > 0 && keys[0] === "G" && <span className="text-xs text-grey">then</span>}
                          <Key>{k}</Key>
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-xs text-grey">On a Mac, use ⌘ in place of Ctrl.</p>
        </div>
      </div>
    </div>
  );
}
