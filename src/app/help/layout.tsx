import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { NewsDot } from "@/components/help/news-dot";

export const metadata: Metadata = {
  title: { default: "Help centre", template: "%s · Flow Help" },
  description: "Guides to every part of Flow: boards, views, automations, sharing, plans and more.",
};

/** Public Help centre: readable signed in or out, so it can be linked from anywhere. */
export default function HelpLayout({ children }: LayoutProps<"/help">) {
  return (
    <div className="flex min-h-dvh px-safe pb-safe flex-col bg-cream text-ink">
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link href="/help" className="flex items-center gap-2 no-underline" aria-label="Flow Help centre">
            <Logo />
            <span className="hidden border-l border-line pl-2 text-sm text-grey sm:inline">Help centre</span>
          </Link>
          <nav className="flex items-center gap-1 text-sm sm:gap-2" aria-label="Help">
            <Link href="/help" className="hidden rounded-md px-3 py-1.5 hover:bg-wash sm:block">
              Guides
            </Link>
            <Link href="/help/whats-new" className="relative rounded-md px-3 py-1.5 hover:bg-wash">
              What&apos;s new
              <NewsDot className="absolute right-1 top-1" />
            </Link>
            <Link href="/home" className="rounded-md bg-black px-3.5 py-1.5 font-medium text-cream hover:opacity-90">
              Open Flow
            </Link>
          </nav>
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-grey sm:px-8">
        <span className="inline-flex items-center gap-3">
          <Logo className="text-ink" /> <span>by Regwell</span>
        </span>
        <nav className="flex gap-4" aria-label="Footer">
          <Link href="/" className="hover:text-ink">
            About Flow
          </Link>
          <Link href="/developers" className="hover:text-ink">
            API
          </Link>
          <Link href="/home" className="hover:text-ink">
            Open Flow
          </Link>
        </nav>
      </footer>
    </div>
  );
}
