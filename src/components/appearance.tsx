"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore, useTransition } from "react";
import { setAppearance } from "@/app/(app)/settings/actions";
import { useToast } from "@/components/ui/toast";
import {
  ACCENTS,
  APPEARANCE_KEY,
  applyAppearance,
  normalize,
  storedAppearance,
  THEMES,
  type Accent,
  type Appearance,
  type Theme,
} from "@/lib/appearance";

const DEFAULT = normalize(null);
let cache: { raw: string | null; value: Appearance } = { raw: null, value: DEFAULT };

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    // Another tab changed it: follow along.
    if (e.key === APPEARANCE_KEY) {
      applyAppearance(storedAppearance());
      cb();
    }
  };
  window.addEventListener("flow-appearance", cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("flow-appearance", cb);
    window.removeEventListener("storage", onStorage);
  };
}

function snapshot(): Appearance {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(APPEARANCE_KEY);
  } catch {}
  if (raw !== cache.raw) cache = { raw, value: storedAppearance() };
  return cache.value;
}

export function useAppearance() {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULT);
}

/** Saves a change: shows it at once, then stores it on the profile. */
function useSaveAppearance() {
  const [, startTransition] = useTransition();
  const toast = useToast();
  return (next: Appearance) => {
    const before = storedAppearance();
    applyAppearance(next);
    startTransition(async () => {
      const res = await setAppearance(next.theme, next.accent);
      if (res.error) {
        applyAppearance(before);
        toast(res.error);
      }
    });
  };
}

/**
 * Copies the profile's saved appearance to this device when it differs, so a choice made
 * on the phone shows up on the laptop too. Runs only when the profile's values change.
 */
export function AppearanceSync({ theme, accent }: { theme: string | null; accent: string | null }) {
  const last = useRef<string | null>(null);
  useEffect(() => {
    const fromProfile = normalize({ theme, accent });
    const key = `${fromProfile.theme}/${fromProfile.accent}`;
    if (last.current === key) return;
    last.current = key;
    const local = storedAppearance();
    if (local.theme !== fromProfile.theme || local.accent !== fromProfile.accent) applyAppearance(fromProfile);
  }, [theme, accent]);
  return null;
}

const THEME_ICON: Record<Theme, typeof Sun> = { system: Monitor, light: Sun, dark: Moon };

/** Three-way Light / Dark / Match device switch. */
export function ThemeSwitch({ className = "" }: { className?: string }) {
  const current = useAppearance();
  const save = useSaveAppearance();
  return (
    <div role="radiogroup" aria-label="Theme" className={`flex rounded-lg border border-line p-0.5 ${className}`}>
      {THEMES.map((t) => {
        const Icon = THEME_ICON[t.id];
        const on = current.theme === t.id;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => save({ ...current, theme: t.id })}
            className={`flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-sm ${
              on ? "bg-ink text-paper" : "text-grey hover:bg-wash hover:text-ink"
            }`}
          >
            <Icon size={15} aria-hidden />
            <span>{t.id === "system" ? "Auto" : t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function AccentPicker() {
  const current = useAppearance();
  const save = useSaveAppearance();
  return (
    <div role="radiogroup" aria-label="Accent colour" className="flex flex-wrap gap-3">
      {ACCENTS.map((a) => {
        const on = current.accent === a.id;
        return (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={a.label}
            title={a.label}
            onClick={() => save({ ...current, accent: a.id as Accent })}
            className={`flex h-11 w-11 items-center justify-center rounded-full ring-offset-2 ring-offset-paper ${on ? "ring-2 ring-ink" : ""}`}
            style={{ background: a.swatch }}
          >
            {on && <Check size={17} className="text-white" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/** The Appearance section of Account settings. */
export function AppearanceSettings() {
  const current = useAppearance();
  const accent = ACCENTS.find((a) => a.id === current.accent);
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-medium">Theme</p>
        <ThemeSwitch className="max-w-sm" />
        <p className="text-sm text-grey">Auto follows your phone or computer, switching to dark at night if it does.</p>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">
          Accent colour <span className="font-normal text-grey">· {accent?.label}</span>
        </p>
        <AccentPicker />
        <p className="text-sm text-grey">Used for highlights, selected rows and links. Only you see it.</p>
      </div>
    </div>
  );
}
