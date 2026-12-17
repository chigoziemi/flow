"use client";

import { useHasNews } from "@/lib/whats-new-seen";

/** A small ochre dot while there's What's new this browser hasn't seen. */
export function NewsDot({ className = "" }: { className?: string }) {
  const news = useHasNews();
  if (!news) return null;
  return (
    <span className={`h-2 w-2 rounded-full bg-ochre ${className}`}>
      <span className="sr-only">(new)</span>
    </span>
  );
}
