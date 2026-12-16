/** Regwell house palette and type, matching the web app's globals.css (light mode). */
export const colors = {
  cream: "#f3efe6",
  paper: "#fbf9f4",
  black: "#000000",
  ink: "#1a1917",
  grey: "#6f6c66",
  soft: "#a8a49b",
  line: "#ddd8cc",
  wash: "#ece7db",
  oxblood: "#7a2e2a",
  ochre: "#b8862b",
  oxbloodTint: "#f3e4e2",
  ochreTint: "#f6ecd6",
  link: "#2f5a4b",
  danger: "#9b3b34",
} as const;

/** Label colours for statuses and avatars, keyed as stored in the database. */
export const labelColors: Record<string, string> = {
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
  sand: "#c9c3b6",
};

export function labelColor(key: string | null | undefined) {
  return labelColors[key ?? ""] ?? labelColors.sand;
}

/** Text that reads on top of a label colour: white on all of them except sand. */
export function onLabel(key: string | null | undefined) {
  return !key || key === "sand" || !labelColors[key] ? colors.ink : "#ffffff";
}

/** Font family names, as registered with useFonts in the root layout. */
export const fonts = {
  sans: "IBMPlexSans_400Regular",
  sansMedium: "IBMPlexSans_500Medium",
  sansSemiBold: "IBMPlexSans_600SemiBold",
  serif: "Newsreader_400Regular",
  serifItalic: "Newsreader_400Regular_Italic",
} as const;
