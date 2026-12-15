"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Next keeps pages you've left alive in the background and shows them again
 * as they were. Server-loaded pages call this to fetch fresh data when they
 * come back into view (not on the first visit, which is already fresh).
 */
export function useRefreshOnReturn() {
  const router = useRouter();
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) router.refresh();
    shown.current = true;
  }, [router]);
}
