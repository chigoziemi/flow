/** Colour keys stored in the database. The hex values live in globals.css so dark mode can adjust them. */
export const LABEL_COLORS = [
  "sage",
  "ochre",
  "oxblood",
  "slate",
  "plum",
  "teal",
  "terracotta",
  "olive",
  "rose",
  "steel",
  "ink",
  "sand",
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

export function colorVar(key: string | null | undefined) {
  const k = LABEL_COLORS.includes(key as LabelColor) ? key : "sand";
  return `var(--label-${k})`;
}

/** Text colour that reads on top of a label colour. */
export function onColor(key: string | null | undefined) {
  return key === "sand" || !key ? "var(--ink)" : "#ffffff";
}

export function initials(name: string | null | undefined, email?: string | null) {
  const source = (name || email || "?").trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function nextColor(used: string[]) {
  const free = LABEL_COLORS.filter((c) => c !== "sand" && !used.includes(c));
  const pool = free.length ? free : LABEL_COLORS.filter((c) => c !== "sand");
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Light-theme hex values of the label colours, for places that can't use CSS variables (doc cursors). */
const LABEL_HEX: Record<LabelColor, string> = {
  sage: "#4f7a5a",
  ochre: "#a8781f",
  oxblood: "#9b3b34",
  slate: "#4a6684",
  plum: "#6e4a6b",
  teal: "#2f6b6b",
  terracotta: "#b0573a",
  olive: "#6b6d33",
  rose: "#a5536a",
  steel: "#5c7887",
  ink: "#2b2a27",
  sand: "#8a8273",
};

export function colorHex(key: string | null | undefined) {
  return LABEL_HEX[(LABEL_COLORS.includes(key as LabelColor) ? key : "sand") as LabelColor];
}
