const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "2026-12-17" -> "17 December 2026", the same on server and client. */
export function formatNewsDate(iso: string): string {
  return DAY.format(new Date(`${iso}T00:00:00Z`));
}

/** Anchor id for a What's new entry. */
export function newsId(date: string, title: string): string {
  return `${date}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}
