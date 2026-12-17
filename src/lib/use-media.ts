"use client";

import { useSyncExternalStore } from "react";

/** True while the media query matches. False on the server and before hydration. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Phone-sized screens (below Tailwind's `md` breakpoint). */
export const useNarrow = () => useMedia("(max-width: 767px)");
