"use client";

import { WifiOff } from "lucide-react";
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";

/** Chrome and Edge's install prompt event (not in the DOM types). */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const InstallContext = createContext<(() => Promise<void>) | null>(null);

/** Install Flow as an app, when the browser offers it; null otherwise (Safari, or already installed). */
export function useInstall() {
  return useContext(InstallContext);
}

/** Registers the service worker and remembers the browser's install prompt. */
export function PwaProvider({ children }: { children: React.ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = prompt
    ? async () => {
        await prompt.prompt();
        await prompt.userChoice;
        setPrompt(null);
      }
    : null;

  return <InstallContext.Provider value={install}>{children}</InstallContext.Provider>;
}

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** A strip under the top bar while the browser is offline. */
export function OfflineBanner() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-ochre-tint px-4 py-1.5 text-sm text-ink">
      <WifiOff size={14} aria-hidden="true" />
      You&apos;re offline. Changes you make now won&apos;t be saved until you&apos;re back online.
    </div>
  );
}
