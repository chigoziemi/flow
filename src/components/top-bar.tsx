"use client";

import { Download, Keyboard, LifeBuoy, ListChecks, LogOut, Menu, Search, Settings, Sparkles } from "lucide-react";
import { NewsDot } from "@/components/help/news-dot";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { SharedBoard, WorkspaceWithBoards } from "@/lib/data";
import type { Profile } from "@/lib/types";
import { AppearanceSync, ThemeSwitch } from "./appearance";
import { Logo } from "./logo";
import { useMobileNav } from "./mobile-nav";
import { NotificationBell } from "./notifications";
import { useInstall } from "./pwa";
import { useShortcutsHelp } from "./shortcuts";
import { SearchDialog } from "./search-dialog";
import { Avatar } from "./ui/avatar";
import { Popover } from "./ui/popover";

export function TopBar({
  profile,
  workspaces,
  shared,
}: {
  profile: Profile;
  workspaces: WorkspaceWithBoards[];
  shared: SharedBoard[];
}) {
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const nav = useMobileNav();
  const showShortcuts = useShortcutsHelp();
  const install = useInstall();

  // Ctrl/⌘ K opens search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header
      className="flex h-topbar shrink-0 items-center justify-between gap-3 bg-nav-bg text-nav-fg"
      // Clear of a sideways phone's notch, with the usual gap otherwise.
      style={{ paddingLeft: "max(0.75rem, env(safe-area-inset-left))", paddingRight: "max(0.75rem, env(safe-area-inset-right))" }}
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => nav.setOpen(true)}
          aria-label="Open navigation"
          className="tap flex items-center justify-center rounded-md p-1.5 hover:bg-current/10 md:hidden"
        >
          <Menu size={20} />
        </button>
        <Link href="/home" className="rounded no-underline" aria-label="Flow home">
          <Logo />
        </Link>
      </div>

      <button
        type="button"
        onClick={() => setSearching(true)}
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        className="tap ml-auto flex h-8 items-center justify-center gap-2 rounded-md px-2 text-sm opacity-80 hover:bg-current/10 hover:opacity-100 sm:ml-0 sm:w-72 sm:border sm:border-current/20 sm:px-3"
      >
        <Search size={16} />
        <span className="hidden flex-1 text-left sm:block">Search</span>
        <kbd className="hidden font-mono text-[11px] opacity-70 sm:block">Ctrl K</kbd>
      </button>

      <div className="flex items-center gap-3">
        <NotificationBell userId={profile.id} />
        <button
          ref={anchor}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="Account menu"
          className="tap flex items-center justify-center rounded-full"
        >
          <Avatar member={profile} size={30} />
        </button>
      </div>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} align="end" className="w-64 p-1.5">
        <div className="border-b border-line px-2.5 pb-2.5 pt-1.5">
          <p className="font-medium">{profile.full_name}</p>
          <p className="truncate text-sm text-grey">{profile.email}</p>
        </div>
        <div className="border-b border-line px-1 py-2">
          <ThemeSwitch />
        </div>
        <div className="border-b border-line py-1.5">
          <MenuLink href="/my-work" onClick={() => setOpen(false)}>
            <ListChecks size={15} className="opacity-70" /> My work
          </MenuLink>
          <MenuLink href="/settings" onClick={() => setOpen(false)}>
            <Settings size={15} className="opacity-70" /> Account settings
          </MenuLink>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              showShortcuts();
            }}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-wash"
          >
            <Keyboard size={15} className="opacity-70" /> Keyboard shortcuts
            <kbd className="ml-auto font-mono text-[11px] text-grey">?</kbd>
          </button>
          <a
            href="/help"
            target="_blank"
            rel="noopener"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-wash"
          >
            <LifeBuoy size={15} className="opacity-70" /> Help centre
          </a>
          <a
            href="/help/whats-new"
            target="_blank"
            rel="noopener"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-wash"
          >
            <Sparkles size={15} className="opacity-70" /> What&apos;s new
            <NewsDot className="ml-auto" />
          </a>
          {install && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                void install();
              }}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-wash"
            >
              <Download size={15} className="opacity-70" /> Install Flow app
            </button>
          )}
        </div>
        <form action="/auth/signout" method="post" className="pt-1.5">
          <button
            type="submit"
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-wash"
          >
            <LogOut size={15} className="opacity-70" /> Sign out
          </button>
        </form>
      </Popover>
      <AppearanceSync theme={profile.theme} accent={profile.accent} />
      {searching && <SearchDialog workspaces={workspaces} shared={shared} onClose={() => setSearching(false)} />}
    </header>
  );
}

function MenuLink({ href, onClick, children }: { href: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Link href={href} onClick={onClick} className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-wash">
      {children}
    </Link>
  );
}
