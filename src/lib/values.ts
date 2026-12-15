import type { FileValue } from "./types";

/** A People cell's user ids (anything else reads as nobody). */
export function asPeople(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** A Files cell's files (anything else reads as none). */
export function asFiles(value: unknown): FileValue[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (v): v is FileValue =>
      Boolean(v) && typeof v === "object" && typeof (v as FileValue).path === "string" && typeof (v as FileValue).name === "string",
  );
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Accepts "example.com" and adds https://; returns null if it still isn't a web address. */
export function normalizeLink(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  const withScheme = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withScheme);
    return u.hostname.includes(".") ? withScheme : null;
  } catch {
    return null;
  }
}

/** Shown in a cell: the address without the scheme or a trailing slash. */
export function displayLink(url: string) {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

/** Status labels that mean the work is finished ("Done", "Fixed", "Shipped"…). */
export const DONE_RE = /\b(done|complete|completed|closed|finished|shipped|resolved|fixed|won|hired|published)\b/i;
