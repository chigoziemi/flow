import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { Logo } from "@/components/logo";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = { title: "You're offline" };

/** Shown by the service worker when a page can't load without a connection. */
export default function Offline() {
  return (
    <div className="flex min-h-dvh px-safe pb-safe flex-col items-center justify-center bg-cream px-6 text-center text-ink">
      <Logo />
      <WifiOff size={28} className="mt-10 text-grey" aria-hidden="true" />
      <h1 className="mt-4 font-serif text-3xl">You&apos;re offline</h1>
      <p className="mt-2 max-w-sm text-grey">
        Flow needs a connection to load your boards. Check your Wi-Fi or mobile data, then try again.
      </p>
      <RetryButton />
    </div>
  );
}
