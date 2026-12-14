"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Logo } from "./logo";
import { NotificationBell } from "./notifications";
import { Avatar } from "./ui/avatar";
import { Popover } from "./ui/popover";
import type { Profile } from "@/lib/types";

export function TopBar({ profile }: { profile: Profile }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);

  return (
    <header className="flex h-12 shrink-0 items-center justify-between bg-nav-bg px-4 text-nav-fg">
      <Link href="/home" className="rounded no-underline" aria-label="Flow home">
        <Logo />
      </Link>
      <div className="flex items-center gap-3">
        <NotificationBell userId={profile.id} />
        <button
          ref={anchor}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="Account menu"
          className="rounded-full"
        >
          <Avatar member={profile} size={30} />
        </button>
      </div>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} align="end" className="w-64 p-1.5">
        <div className="border-b border-line px-2.5 pb-2.5 pt-1.5">
          <p className="font-medium">{profile.full_name}</p>
          <p className="truncate text-sm text-grey">{profile.email}</p>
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
    </header>
  );
}
