"use client";

import { createContext, useContext, useMemo, useState } from "react";

type MobileNav = { open: boolean; setOpen: (open: boolean) => void };

const Ctx = createContext<MobileNav>({ open: false, setOpen: () => {} });

/** Whether the sidebar drawer is open on small screens (the top bar's menu button toggles it). */
export function MobileNavProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ open, setOpen }), [open]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMobileNav() {
  return useContext(Ctx);
}
