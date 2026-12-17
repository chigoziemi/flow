"use client";

import { useEffect, useSyncExternalStore } from "react";
import { LATEST_NEWS } from "@/content/whats-new";

// The date of the newest What's new entry this browser has seen.
const KEY = "flow:whats-new-seen";
const EVENT = "flow:whats-new-seen";

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange); // other tabs
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** True when there's news this browser hasn't seen. False on the server, so nothing flashes. */
export function useHasNews(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (read() ?? "") < LATEST_NEWS,
    () => false,
  );
}

/** Marks the latest news as seen, for the What's new page. */
export function MarkNewsSeen() {
  useEffect(() => {
    try {
      localStorage.setItem(KEY, LATEST_NEWS);
      window.dispatchEvent(new Event(EVENT));
    } catch {
      // Private browsing without storage: the dot just stays.
    }
  }, []);
  return null;
}
