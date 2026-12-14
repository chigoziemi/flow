const rtf = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });

/** "just now", "5m", "3h", "yesterday", then a date. */
export function timeAgo(iso: string, now = Date.now()) {
  const secs = Math.round((now - new Date(iso).getTime()) / 1000);
  if (secs < 45) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? "yesterday" : rtf.format(-days, "day");
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: days > 300 ? "numeric" : undefined });
}
