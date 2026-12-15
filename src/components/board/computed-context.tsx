"use client";

import { createContext, useContext } from "react";
import type { Computed, Linked } from "@/lib/computed";
import type { Item } from "@/lib/types";

/** What formula, connect, mirror and time cells need beyond their own value. */
export type ComputedData = {
  computed: Computed;
  /** Every item that can be shown: this board's and the connected boards'. */
  items: Map<string, Item>;
  linked: Linked;
};

export const ComputedContext = createContext<ComputedData | null>(null);

export function useComputed() {
  return useContext(ComputedContext);
}
